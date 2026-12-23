import { addDays } from "../dateRanges";
import { getDb } from "../db";
import { chatgptGetInsightsAll, getChatgptAdAccount } from "./api";

/**
 * El gasto de ChatGPT Ads se finaliza con horas de retraso y los últimos
 * días pueden cambiar. Cada sync vuelve a pedir al menos estos días.
 */
export const CHATGPT_REFRESH_DAYS = 3;

/**
 * Nombres canónicos: la API rechaza con 400 cualquier otro. La respuesta los trae planos
 * (campaign.spend -> spend, metadata.readable_time -> readable_time) y start_time siempre viene.
 * Sin conversiones: "conversions" no está entre los campos que acepta la cuenta (23-dic-2026).
 */
const INSIGHT_FIELDS = [
  "campaign.id",
  "campaign.name",
  "metadata.readable_time",
  "campaign.impressions",
  "campaign.clicks",
  "campaign.spend",
];

/** Hoy (YYYY-MM-DD) en la zona horaria de la cuenta. La API rechaza fechas futuras. */
function todayIn(timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** Fecha local de la fila: readable_time si trae YYYY-MM-DD, si no start_time. */
function rowDate(row: Record<string, unknown>, timezone: string): string {
  const readable = String(row.readable_time ?? "");
  const match = readable.match(/\d{4}-\d{2}-\d{2}/);
  if (match) return match[0];

  const start = row.start_time;
  if (typeof start === "number" || /^\d+$/.test(String(start ?? ""))) {
    const ms = Number(start) * 1000;
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(ms));
    } catch {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }
  const iso = String(start ?? "").match(/\d{4}-\d{2}-\d{2}/);
  return iso ? iso[0] : "";
}

/** `null` en la API significa "no disponible"; aquí se guarda como 0. */
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v) || 0);

export interface ChatgptSyncResult {
  syncRunId: number;
  accountId: string;
  accountName: string;
  currency: string;
  dateFrom: string;
  dateTo: string;
  rows: number;
  campaigns: number;
  spend: number;
}

export async function syncChatgptAds(
  requestedFrom: string,
  requestedTo: string
): Promise<ChatgptSyncResult> {
  const db = getDb();
  const run = db
    .prepare(
      `INSERT INTO chatgpt_ads_sync_runs (date_from, date_to, status) VALUES (?, ?, 'running')`
    )
    .run(requestedFrom, requestedTo);
  const runId = Number(run.lastInsertRowid);

  try {
    const account = await getChatgptAdAccount();
    if (!account.id) throw new Error("GET /ad_account no devolvió el id de la cuenta");

    // Nunca pedir fechas futuras (en la zona de la cuenta) y siempre
    // incluir los últimos días, que son los que se siguen ajustando.
    const today = todayIn(account.timezone);
    const dateTo = requestedTo > today ? today : requestedTo;
    const refreshFrom = addDays(today, -(CHATGPT_REFRESH_DAYS - 1));
    let dateFrom = requestedFrom;
    if (dateTo >= refreshFrom && dateFrom > refreshFrom) dateFrom = refreshFrom;
    if (dateFrom > dateTo) dateFrom = dateTo;

    const rows = await chatgptGetInsightsAll("/ad_account/insights", {
      aggregation_level: "campaign",
      time_granularity: "daily",
      reporting_timezone: "account",
      time_ranges: [JSON.stringify({ type: "date_range", since: dateFrom, until: dateTo })],
      fields: INSIGHT_FIELDS,
    });

    const parsed = rows
      .map((row) => {
        const spend = num(row.spend);
        const impressions = num(row.impressions);
        const clicks = num(row.clicks);
        const conversions = num(row.conversions);
        return {
          account_id: account.id,
          campaign_id: String(row.campaign_id ?? ""),
          campaign_name: String(row.campaign_name ?? ""),
          date: rowDate(row, account.timezone),
          currency: account.currency,
          spend,
          impressions,
          clicks,
          conversions,
          ctr: impressions > 0 ? (clicks / impressions) * 100 : 0,
          cpc: clicks > 0 ? spend / clicks : 0,
          cpm: impressions > 0 ? (spend / impressions) * 1000 : 0,
          cpa: conversions > 0 ? spend / conversions : 0,
        };
      })
      .filter((r) => r.campaign_id && r.date);

    // Se reemplaza el rango completo: así un día corregido a 0 por la API
    // no se queda con el valor viejo, y re-sincronizar nunca duplica.
    const deleteRange = db.prepare(
      `DELETE FROM chatgpt_ads_campaign_daily WHERE account_id = ? AND date BETWEEN ? AND ?`
    );
    const insert = db.prepare(
      `INSERT INTO chatgpt_ads_campaign_daily
         (account_id, campaign_id, campaign_name, date, currency, spend, impressions,
          clicks, conversions, ctr, cpc, cpm, cpa, synced_at)
       VALUES (@account_id, @campaign_id, @campaign_name, @date, @currency, @spend, @impressions,
               @clicks, @conversions, @ctr, @cpc, @cpm, @cpa, datetime('now'))
       ON CONFLICT (account_id, campaign_id, date) DO UPDATE SET
         campaign_name=excluded.campaign_name, currency=excluded.currency,
         spend=excluded.spend, impressions=excluded.impressions, clicks=excluded.clicks,
         conversions=excluded.conversions, ctr=excluded.ctr, cpc=excluded.cpc,
         cpm=excluded.cpm, cpa=excluded.cpa, synced_at=excluded.synced_at`
    );
    db.transaction(() => {
      deleteRange.run(account.id, dateFrom, dateTo);
      for (const row of parsed) insert.run(row);
    })();

    const campaigns = new Set(parsed.map((r) => r.campaign_id)).size;
    const spend = parsed.reduce((s, r) => s + r.spend, 0);
    db.prepare(
      `UPDATE chatgpt_ads_sync_runs
       SET status='success', account_id=?, date_from=?, date_to=?, campaigns_rows=?,
           finished_at=datetime('now')
       WHERE id=?`
    ).run(account.id, dateFrom, dateTo, parsed.length, runId);

    return {
      syncRunId: runId,
      accountId: account.id,
      accountName: account.name,
      currency: account.currency,
      dateFrom,
      dateTo,
      rows: parsed.length,
      campaigns,
      spend,
    };
  } catch (err) {
    db.prepare(
      `UPDATE chatgpt_ads_sync_runs SET status='error', error=?, finished_at=datetime('now') WHERE id=?`
    ).run(err instanceof Error ? err.message : String(err), runId);
    throw err;
  }
}
