/**
 * Evidencia de una alerta: lo que hace falta para decidir sin salir de la
 * página. Cómo viene por semana, cómo está contra las demás campañas, en qué
 * palabras o anuncios se va el gasto y qué se le ha cambiado.
 */
import { entities, type AlertFigures, type AlertGroup, type AlertStatus, type Entity } from "./alerts";
import { addDays, getPeriodLengthDays, type DateRange } from "./dateRanges";
import { getDb } from "./db";
import { accountFor } from "./overview";
import { presetRange } from "./period";
import { campaignType } from "./platforms";
import type { Platform } from "./recommendationActionRules";

const WEEKS = 8;
/** De las atendidas solo se arma la de las más recientes: la lista crece sin límite. */
const RESOLVED = 40;
const PARTS = 14;
const CHANGES = 6;

export interface EvidenceRow {
  id: string;
  name: string;
  spend: number;
  contacts: number;
  /** null = todavía no trae contactos. */
  cpl: number | null;
}

export interface PartRow extends EvidenceRow {
  /** Ya gastó lo que cuestan dos contactos y no ha traído ninguno. */
  wasted: boolean;
}

export type PartKind = "keyword" | "ad" | "group";

export interface AlertEvidence {
  days: number;
  own: AlertFigures;
  /** Toda la plataforma en las mismas fechas: de aquí salen el promedio y los porcentajes. */
  total: AlertFigures;
  weeks: Array<{ from: string; spend: number; contacts: number }>;
  peers: EvidenceRow[];
  parts: { kind: PartKind; rows: PartRow[] };
  /** La campaña activa con contactos más baratos, para comparar a dónde rendiría más el dinero. */
  better: EvidenceRow | null;
  changes: Array<{ at: string; text: string }>;
}

const SOURCE = {
  meta: { campaigns: "meta_ads_campaign_daily", spend: "spend", contacts: "results", type: "objective" },
  google: { campaigns: "google_ads_campaign_daily", spend: "cost", contacts: "conversions", type: "channel_type" },
} as const;

interface Sums {
  id: string;
  name: string;
  spend: number;
  contacts: number;
  clicks: number;
  impressions: number;
}

const cplOf = (r: { spend: number; contacts: number }) => (r.contacts > 0 ? r.spend / r.contacts : null);

function figures(rows: Sums[]): AlertFigures {
  const t = rows.reduce(
    (a, r) => ({ spend: a.spend + r.spend, contacts: a.contacts + r.contacts, clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }),
    { spend: 0, contacts: 0, clicks: 0, impressions: 0 }
  );
  return { spend: t.spend, contacts: t.contacts, cpl: cplOf(t), ctr: t.impressions > 0 ? (t.clicks / t.impressions) * 100 : 0 };
}

const row = (r: Sums): EvidenceRow => ({ id: r.id, name: r.name, spend: r.spend, contacts: r.contacts, cpl: cplOf(r) });

/** Lo que gastó sin traer a nadie va primero; lo demás, de lo que más gasta a lo que menos. */
export function rankParts(rows: Array<Omit<Sums, "clicks" | "impressions">>, average: number | null): PartRow[] {
  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      spend: r.spend,
      contacts: r.contacts,
      cpl: cplOf(r),
      wasted: r.contacts <= 0 && average !== null && r.spend >= 2 * average,
    }))
    .sort((a, b) => Number(b.wasted) - Number(a.wasted) || b.spend - a.spend);
}

/**
 * A dónde rendiría más ese dinero: la campaña activa con contactos más baratos,
 * de preferencia del mismo tipo. Las de marca no cuentan: solo salen a quien ya
 * busca PlayOut y no crecen con más presupuesto.
 */
export function betterCampaign(
  own: { id: string; cpl: number | null; type: string },
  peers: Array<EvidenceRow & { type: string; active: boolean }>
): EvidenceRow | null {
  const brand = (name: string) => /brand/i.test(name) && !/no[\s_-]*brand/i.test(name);
  const cheaper = peers
    .filter((p) => p.id !== own.id && p.active && p.contacts >= 5 && p.cpl !== null && !brand(p.name) && (own.cpl === null || p.cpl < own.cpl))
    .sort((a, b) => a.cpl! - b.cpl!);
  const pick = cheaper.find((p) => p.type === own.type) ?? cheaper[0];
  return pick ? { id: pick.id, name: pick.name, spend: pick.spend, contacts: pick.contacts, cpl: pick.cpl } : null;
}

class PlatformEvidence {
  private known: Map<string, Entity>;
  private byRange = new Map<string, Array<Sums & { type: string }>>();
  private daily: Map<string, Map<string, { spend: number; contacts: number }>>;
  private last: string;
  private log: Map<string, AlertEvidence["changes"]>;

  constructor(private platform: Platform, private accountId: string, done: AlertGroup[]) {
    const { campaigns, spend, contacts } = SOURCE[platform];
    this.known = entities(platform, accountId);
    const { last } = getDb().prepare(`SELECT MAX(date) last FROM ${campaigns} WHERE account_id = ?`).get(accountId) as { last: string | null };
    this.last = last ?? presetRange("30").dateTo;
    this.daily = new Map();
    const days = getDb()
      .prepare(`SELECT campaign_id id, date, ${spend} spend, ${contacts} contacts FROM ${campaigns} WHERE account_id = ? AND date > ?`)
      .all(accountId, addDays(this.last, -7 * WEEKS)) as Array<{ id: string; date: string; spend: number; contacts: number }>;
    for (const d of days) {
      const own = this.daily.get(String(d.id)) ?? new Map();
      own.set(d.date, d);
      this.daily.set(String(d.id), own);
    }
    this.log = this.changes(done);
  }

  /** Editor y simulador dejan su renglón; lo que se aplica desde una alerta queda en la nota de la alerta. */
  private changes(done: AlertGroup[]) {
    const out = new Map<string, AlertEvidence["changes"]>();
    const add = (campaign: string, at: string, text: string) => {
      const list = out.get(campaign) ?? [];
      // Una acción cierra varios avisos con la misma nota: se cuenta una vez.
      if (!list.some((c) => c.text === text && c.at.slice(0, 10) === at.slice(0, 10))) out.set(campaign, [...list, { at, text }]);
    };
    const level: Record<string, string> = { campaign: "campaign", group: this.platform === "meta" ? "adset" : "ad_group", ad: "ad" };
    const rows = getDb()
      .prepare(`SELECT level, entity_id, entity_name, changes, created_at FROM campaign_change_log WHERE platform = ? AND status = 'success' ORDER BY id DESC LIMIT 500`)
      .all(this.platform) as Array<{ level: string; entity_id: string; entity_name: string; changes: string; created_at: string }>;
    for (const r of rows) {
      const campaign = r.level === "campaign" ? r.entity_id : this.known.get(`${level[r.level]}:${r.entity_id}`)?.campaignId;
      if (!campaign) continue;
      const lines = JSON.parse(r.changes || "[]") as Array<{ label: string; from: string; to: string }>;
      const what = lines.map((l) => `${l.label}: ${l.from} → ${l.to}`).join(" · ");
      add(campaign, r.created_at, r.level === "campaign" ? what : `${r.entity_name}. ${what}`);
    }
    for (const g of done) {
      if (g.platform !== this.platform || !g.campaignId || !g.resolvedAt) continue;
      const note = g.note?.replace(/^(Aplicado desde la Media Suite|Atendida con el mismo cambio)\. /, "");
      add(g.campaignId, g.resolvedAt, note || `Se marcó como hecha: ${g.title.toLowerCase()}`);
    }
    for (const [id, list] of out) out.set(id, list.sort((a, b) => b.at.localeCompare(a.at)).slice(0, CHANGES));
    return out;
  }

  private campaigns(range: DateRange) {
    const key = `${range.dateFrom}:${range.dateTo}`;
    const found = this.byRange.get(key);
    if (found) return found;
    const { campaigns, spend, contacts, type } = SOURCE[this.platform];
    const rows = (
      getDb()
        .prepare(
          `SELECT campaign_id id, MAX(campaign_name) name, MAX(${type}) type, SUM(${spend}) spend, SUM(${contacts}) contacts,
                  SUM(clicks) clicks, SUM(impressions) impressions
           FROM ${campaigns} WHERE account_id = ? AND date BETWEEN ? AND ? GROUP BY campaign_id HAVING SUM(${spend}) > 0`
        )
        .all(this.accountId, range.dateFrom, range.dateTo) as Array<Sums & { type: string | null }>
    ).map((r) => ({
      ...r,
      id: String(r.id),
      name: this.known.get(`campaign:${r.id}`)?.campaignName ?? r.name,
      type: campaignType(r.type),
    }));
    this.byRange.set(key, rows);
    return rows;
  }

  private parts(campaignId: string, range: DateRange, average: number | null): AlertEvidence["parts"] {
    const read = (table: string, id: string, name: string, spend: string, contacts: string) =>
      getDb()
        .prepare(
          `SELECT ${id} id, MAX(${name}) name, SUM(${spend}) spend, SUM(${contacts}) contacts FROM ${table}
           WHERE account_id = ? AND campaign_id = ? AND date BETWEEN ? AND ? GROUP BY ${id} HAVING SUM(${spend}) > 0`
        )
        .all(this.accountId, campaignId, range.dateFrom, range.dateTo) as Array<{ id: string; name: string; spend: number; contacts: number }>;
    const pack = (kind: PartKind, rows: ReturnType<typeof read>) => ({ kind, rows: rankParts(rows, average).slice(0, PARTS) });
    if (this.platform === "meta") return pack("ad", read("meta_ads_ad_daily", "ad_id", "ad_name", "spend", "results"));
    // La misma palabra puede estar en varios grupos: se suma. Sin palabras clave (Máximo rendimiento, Display) van sus grupos.
    const words = read("google_ads_keyword_daily", "LOWER(keyword_text)", "keyword_text", "cost", "conversions");
    if (words.length > 0) return pack("keyword", words);
    return pack("group", read("google_ads_adgroup_daily", "ad_group_id", "ad_group_name", "cost", "conversions"));
  }

  /** De la más vieja a la más nueva, desde la primera en que gastó. */
  private weeks(campaignId: string): AlertEvidence["weeks"] {
    const days = this.daily.get(campaignId);
    const weeks = Array.from({ length: WEEKS }, (_, i) => {
      const from = addDays(this.last, 1 - 7 * (WEEKS - i));
      const week = { from, spend: 0, contacts: 0 };
      for (let d = 0; d < 7; d++) {
        const day = days?.get(addDays(from, d));
        week.spend += day?.spend ?? 0;
        week.contacts += day?.contacts ?? 0;
      }
      return week;
    });
    const first = weeks.findIndex((w) => w.spend > 0);
    return first < 0 ? [] : weeks.slice(Math.min(first, WEEKS - 3));
  }

  of(alert: AlertGroup): AlertEvidence | null {
    const range = alert.range ?? presetRange("30");
    const all = this.campaigns(range);
    const own = all.find((c) => c.id === alert.campaignId);
    if (!own) return null;
    const total = figures(all);
    const peers = all.map((c) => ({ ...row(c), type: c.type, active: this.known.get(`campaign:${c.id}`)?.active ?? true }));
    return {
      days: getPeriodLengthDays(range.dateFrom, range.dateTo),
      own: figures([own]),
      total,
      weeks: this.weeks(own.id),
      peers: all.map(row).sort((a, b) => (a.cpl ?? Infinity) - (b.cpl ?? Infinity) || b.spend - a.spend),
      parts: this.parts(own.id, range, total.cpl),
      better: betterCampaign({ id: own.id, cpl: cplOf(own), type: own.type }, peers),
      changes: this.log.get(own.id) ?? [],
    };
  }
}

export function getEvidence(groups: Record<AlertStatus, AlertGroup[]>): Record<string, AlertEvidence> {
  const out: Record<string, AlertEvidence> = {};
  const platforms = new Map<Platform, PlatformEvidence>();
  for (const alert of [...groups.pending, ...groups.done.slice(0, RESOLVED), ...groups.discarded.slice(0, RESOLVED)]) {
    // La alerta de medición es de la plataforma, no de una campaña.
    if (!alert.campaignId) continue;
    let source = platforms.get(alert.platform);
    if (!source) {
      source = new PlatformEvidence(alert.platform, accountFor(alert.platform), groups.done);
      platforms.set(alert.platform, source);
    }
    const evidence = source.of(alert);
    if (evidence) out[alert.key] = evidence;
  }
  return out;
}
