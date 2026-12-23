/**
 * Orquesta Budget Navigator: lee historial diario de campañas activas
 * (Meta + Google), resuelve categoría, calcula promedios de cuenta por
 * categoría, corre las 4 reglas del motor inteligente y el reparto del
 * presupuesto maestro, inserta los findings en las tablas de
 * recomendaciones existentes, y persiste el snapshot en
 * `budget_navigator_state`.
 *
 * Solo corre bajo demanda (botón "Recalcular ahora" o auto-recálculo si
 * el último snapshot tiene más de 1 hora) -- nunca en segundo plano.
 */

import { getDb } from "../db";
import { chatgptAdsConfigured, getGoogleAccounts, getMetaAccounts } from "../env";
import { googleAdsConnected } from "../google/oauth";
import { getChatgptAccountId, getChatgptDailySeries, getChatgptSpendSince } from "../chatgpt/queries";
import { classifyGoogleChannelType, classifyMetaObjective, type CampaignCategory } from "../campaignCategory";
import { googleChannelTypeByCampaignId } from "../google/recommendations";
import { metaObjectiveByCampaignId } from "../meta/recommendations";
import { getGoogleCampaignLive } from "../google/actions";
import { getMetaAccountCurrency, getMetaEntityLive } from "../meta/actions";
import { evaluateBudgetHistory, LOOKBACK_DAYS, type BudgetFinding, type DailyMetricRow } from "./rules";
import { allocateBudget, type CampaignAllocationInput } from "./allocate";
import { projectMonthEnd, type ForecastResult } from "./forecast";
import { getGoals } from "./goals";
import { portfolioIdByCampaign } from "./portfolios";

// 31 para cubrir el MTD completo en meses de 31 días (el forecast filtra por
// fecha >= 1º del mes, así que la ventana debe alcanzar siempre esa fecha).
const BASELINE_DAYS = 31;
const MAX_CAMPAIGNS_PER_PLATFORM = 25;
const STALE_MS = 60 * 60 * 1000; // 1 hora

/**
 * Gasto de ChatGPT Ads del mes en curso. Si la API está conectada y ya hay
 * una sync exitosa, sale de los datos sincronizados; si no, se usa el monto
 * capturado a mano en el formulario de presupuesto maestro.
 */
function resolveChatgptAdsSpend(manualSpend: number, now = new Date()): { spend: number; auto: boolean } {
  if (!chatgptAdsConfigured()) return { spend: manualSpend, auto: false };
  const accountId = getChatgptAccountId();
  if (!accountId) return { spend: manualSpend, auto: false };
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  return { spend: getChatgptSpendSince(accountId, monthStart), auto: true };
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDate(d);
}

export interface CampaignTrack {
  platform: "meta" | "google";
  campaignId: string;
  name: string;
  category: CampaignCategory;
  active: boolean;
  daily: DailyMetricRow[]; // orden ascendente, ventana de BASELINE_DAYS
}

// ---------- Meta ----------

interface MetaRawRow {
  campaign_id: string;
  campaign_name: string;
  status: string;
  date: string;
  spend: number;
  clicks: number;
  results: number;
  purchases: number;
  purchase_value: number;
}

export function fetchMetaTracks(accountId: string): CampaignTrack[] {
  const db = getDb();
  const dateFrom = daysAgo(BASELINE_DAYS - 1);
  const dateTo = isoDate(new Date());
  const rows = db
    .prepare(
      `SELECT campaign_id, campaign_name, status, date, spend, clicks, results, purchases, purchase_value
       FROM meta_ads_campaign_daily
       WHERE account_id = ? AND date BETWEEN ? AND ?
       ORDER BY campaign_id, date`
    )
    .all(accountId, dateFrom, dateTo) as MetaRawRow[];

  const objectiveByCampaignId = metaObjectiveByCampaignId(accountId, dateFrom, dateTo);
  const byCampaign = new Map<string, MetaRawRow[]>();
  for (const r of rows) {
    const arr = byCampaign.get(r.campaign_id) ?? [];
    arr.push(r);
    byCampaign.set(r.campaign_id, arr);
  }

  const tracks: CampaignTrack[] = [];
  for (const [campaignId, campaignRows] of byCampaign) {
    const category = classifyMetaObjective(objectiveByCampaignId.get(campaignId));
    const last = campaignRows[campaignRows.length - 1];
    const daily: DailyMetricRow[] = campaignRows.map((r) => ({
      date: r.date,
      spend: r.spend ?? 0,
      conversions:
        category === "sales" ? r.purchases ?? 0 : category === "traffic" ? r.clicks ?? 0 : r.results ?? 0,
      value: category === "sales" ? r.purchase_value ?? 0 : 0,
    }));
    tracks.push({
      platform: "meta",
      campaignId,
      name: last.campaign_name ?? "",
      category,
      active: (last.status ?? "").toUpperCase() === "ACTIVE",
      daily,
    });
  }
  return tracks;
}

// ---------- Google ----------

interface GoogleRawRow {
  campaign_id: string;
  campaign_name: string;
  status: string;
  date: string;
  cost: number;
  clicks: number;
  conversions: number;
  conversions_value: number;
}

export function fetchGoogleTracks(accountId: string): CampaignTrack[] {
  const db = getDb();
  const dateFrom = daysAgo(BASELINE_DAYS - 1);
  const dateTo = isoDate(new Date());
  const rows = db
    .prepare(
      `SELECT campaign_id, campaign_name, status, date, cost, clicks, conversions, conversions_value
       FROM google_ads_campaign_daily
       WHERE account_id = ? AND date BETWEEN ? AND ?
       ORDER BY campaign_id, date`
    )
    .all(accountId, dateFrom, dateTo) as GoogleRawRow[];

  const channelByCampaignId = googleChannelTypeByCampaignId(accountId, dateFrom, dateTo);
  const byCampaign = new Map<string, GoogleRawRow[]>();
  for (const r of rows) {
    const arr = byCampaign.get(r.campaign_id) ?? [];
    arr.push(r);
    byCampaign.set(r.campaign_id, arr);
  }

  const tracks: CampaignTrack[] = [];
  for (const [campaignId, campaignRows] of byCampaign) {
    const category = classifyGoogleChannelType(channelByCampaignId.get(campaignId));
    const last = campaignRows[campaignRows.length - 1];
    const daily: DailyMetricRow[] = campaignRows.map((r) => ({
      date: r.date,
      spend: r.cost ?? 0,
      conversions: category === "traffic" ? r.clicks ?? 0 : r.conversions ?? 0,
      value: category === "sales" ? r.conversions_value ?? 0 : 0,
    }));
    tracks.push({
      platform: "google",
      campaignId,
      name: last.campaign_name ?? "",
      category,
      active: (last.status ?? "").toUpperCase() === "ENABLED",
      daily,
    });
  }
  return tracks;
}

// ---------- Promedios de cuenta por categoría (ventana de baseline) ----------

function categoryBaseline(tracks: CampaignTrack[]) {
  const totals: Record<string, { spend: number; value: number; conversions: number }> = {};
  for (const t of tracks) {
    const b = (totals[t.category] ??= { spend: 0, value: 0, conversions: 0 });
    for (const d of t.daily) {
      b.spend += d.spend;
      b.value += d.value;
      b.conversions += d.conversions;
    }
  }
  const salesRoas = (totals.sales?.spend ?? 0) > 0 ? totals.sales.value / totals.sales.spend : 0;
  const leadsCpa =
    (totals.leads?.conversions ?? 0) > 0 ? totals.leads.spend / totals.leads.conversions : 0;
  const trafficCpc =
    (totals.traffic?.conversions ?? 0) > 0 ? totals.traffic.spend / totals.traffic.conversions : 0;
  return { salesRoas, leadsCpa, trafficCpc };
}

// ---------- Forecast a nivel cuenta (gasto total, sin desglose por categoría) ----------

function fetchAccountDailyTotals(
  metaAccountId: string | undefined,
  googleAccountId: string | undefined,
  chatgptAccountId: string | undefined,
  dateFrom: string,
  dateTo: string
): DailyMetricRow[] {
  const db = getDb();
  const totals = new Map<string, number>();

  if (metaAccountId) {
    const rows = db
      .prepare(
        `SELECT date, SUM(spend) s FROM meta_ads_campaign_daily
         WHERE account_id = ? AND date BETWEEN ? AND ? GROUP BY date`
      )
      .all(metaAccountId, dateFrom, dateTo) as Array<{ date: string; s: number }>;
    for (const r of rows) totals.set(r.date, (totals.get(r.date) ?? 0) + (r.s ?? 0));
  }
  if (googleAccountId) {
    const rows = db
      .prepare(
        `SELECT date, SUM(cost) s FROM google_ads_campaign_daily
         WHERE account_id = ? AND date BETWEEN ? AND ? GROUP BY date`
      )
      .all(googleAccountId, dateFrom, dateTo) as Array<{ date: string; s: number }>;
    for (const r of rows) totals.set(r.date, (totals.get(r.date) ?? 0) + (r.s ?? 0));
  }

  // Sin esto el cierre estimado dejaba fuera a ChatGPT Ads, que sí está en lo consumido.
  if (chatgptAccountId) {
    for (const r of getChatgptDailySeries(chatgptAccountId, dateFrom, dateTo)) {
      totals.set(r.date, (totals.get(r.date) ?? 0) + (r.spend ?? 0));
    }
  }

  // conversions/value en 0: mezclar leads+ventas+tráfico de dos plataformas en
  // un solo número no tiene sentido semántico -- el detalle por KPI ya vive
  // en los findings por campaña, donde la categoría sí está bien definida.
  return Array.from(totals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, spend]) => ({ date, spend, conversions: 0, value: 0 }));
}

// ---------- Recomendaciones (reusa las tablas existentes) ----------

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2 };

function persistFindings(
  platform: "meta" | "google",
  accountId: string,
  items: Array<{ campaignId: string; name: string; findings: BudgetFinding[] }>
) {
  const table = platform === "google" ? "google_ads_recommendations" : "meta_ads_recommendations";
  const db = getDb();
  const insert = db.prepare(
    `INSERT INTO ${table} (account_id, level, entity_id, entity_name, rule, priority, title, detail, kpi_snapshot)
     VALUES (?, 'campaign', ?, ?, ?, ?, ?, ?, '{}')`
  );
  const tx = db.transaction(() => {
    db.prepare(`DELETE FROM ${table} WHERE account_id = ? AND status = 'pending' AND rule LIKE 'bn_%'`).run(
      accountId
    );
    for (const item of items) {
      for (const f of item.findings) {
        insert.run(accountId, item.campaignId, item.name, f.rule, f.priority, f.title, f.detail);
      }
    }
  });
  tx();
}

export interface RecalculateResult {
  computedAt: string;
  monthlyBudget: number;
  chatgptAdsSpend: number;
  /** true si chatgptAdsSpend viene de la API de ChatGPT Ads (no editable a mano). */
  chatgptAdsAuto: boolean;
  currency: string;
  totalDailyBudget: number;
  totalSpendMtd: number;
  campaignSnapshots: Array<{
    platform: "meta" | "google";
    campaignId: string;
    name: string;
    category: CampaignCategory;
    currentDailyBudget: number | null;
    targetDailyBudget: number;
    findingCount: number;
    projectedSpendEom: number;
    projectedResultEom: number;
    deviationPct: number | null;
    spend: number;
    conversions: number;
    value: number;
    clicks: number;
    portfolioId: number | null;
  }>;
  /** Promedio de gasto diario de los últimos FORECAST_WINDOW_DAYS días, cuenta completa. */
  totalDailyRunRate: number;
  /** Proyección de gasto total (todas las cuentas) a fin de mes, al ritmo actual. */
  projectedSpendEom: number;
  projectedDaysRemaining: number;
}

export async function recalculateBudgetNavigator(): Promise<RecalculateResult> {
  const db = getDb();
  const stateRow = db.prepare(`SELECT * FROM budget_navigator_state WHERE id = 1`).get() as
    | { monthly_budget: number; chatgpt_ads_spend: number; currency: string }
    | undefined;
  const monthlyBudget = stateRow?.monthly_budget ?? 0;
  const { spend: chatgptAdsSpend, auto: chatgptAdsAuto } = resolveChatgptAdsSpend(
    stateRow?.chatgpt_ads_spend ?? 0
  );

  const metaAccountId = getMetaAccounts()[0];
  const googleAccountId = googleAdsConnected() ? getGoogleAccounts()[0] : undefined;

  let currency = stateRow?.currency ?? "MXN";
  if (metaAccountId) {
    try {
      currency = await getMetaAccountCurrency(metaAccountId);
    } catch {
      /* se mantiene la moneda guardada si falla */
    }
  }

  const metaTracks = metaAccountId ? fetchMetaTracks(metaAccountId) : [];
  const googleTracks = googleAccountId ? fetchGoogleTracks(googleAccountId) : [];
  const allTracks = [...metaTracks, ...googleTracks];
  const baseline = categoryBaseline(allTracks);

  // Si el usuario definió una meta de KPI por categoría, se usa en vez del
  // promedio de cuenta -- tanto para las reglas de racha (evaluateBudgetHistory)
  // como para el reparto (allocateBudget), así ambos quedan consistentes.
  const goals = getGoals();
  const effectiveSalesRoas = goals.sales?.roasTarget ?? baseline.salesRoas;
  const effectiveLeadsCpa = goals.leads?.cpaTarget ?? baseline.leadsCpa;
  const effectiveTrafficCpc = goals.traffic?.cpaTarget ?? baseline.trafficCpc;

  const now = new Date();
  const nowHour = now.getHours();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const totalDailyBudget = monthlyBudget > 0 ? monthlyBudget / daysInMonth : 0;
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;

  // Solo se procesan campañas activas, acotado por gasto reciente para no
  // disparar demasiadas llamadas en vivo a la API en cuentas grandes.
  const activeSorted = allTracks
    .filter((t) => t.active && t.daily.length > 0)
    .sort((a, b) => {
      const spendA = a.daily.reduce((s, d) => s + d.spend, 0);
      const spendB = b.daily.reduce((s, d) => s + d.spend, 0);
      return spendB - spendA;
    })
    .slice(0, MAX_CAMPAIGNS_PER_PLATFORM * 2);

  const allocationInputs: CampaignAllocationInput[] = [];
  const ruleFindingsByCampaign = new Map<string, BudgetFinding[]>();
  const liveBudgetByCampaign = new Map<string, number | null>();
  const forecastByCampaign = new Map<string, ForecastResult>();
  const totalsByCampaign = new Map<
    string,
    { spend: number; conversions: number; value: number; clicks: number }
  >();

  for (const track of activeSorted) {
    let currentDailyBudget: number | null = null;
    try {
      if (track.platform === "meta") {
        const live = await getMetaEntityLive(track.campaignId, currency);
        currentDailyBudget = live.dailyBudget;
      } else if (googleAccountId) {
        const live = await getGoogleCampaignLive(googleAccountId, track.campaignId);
        currentDailyBudget = live.amountMicros > 0 ? live.amountMicros / 1_000_000 : null;
      }
    } catch {
      currentDailyBudget = null; // no bloquea el resto del recálculo
    }
    liveBudgetByCampaign.set(track.campaignId, currentDailyBudget);

    const days = track.daily.slice(-LOOKBACK_DAYS);
    const avgCpa = track.category === "leads" ? effectiveLeadsCpa : effectiveTrafficCpc;
    const findings = evaluateBudgetHistory({
      name: track.name,
      category: track.category,
      days,
      avgRoas: effectiveSalesRoas,
      avgCpa,
      currentDailyBudget,
      nowHour,
    });

    const forecast = projectMonthEnd({
      name: track.name,
      category: track.category,
      daily: track.daily.filter((d) => d.date >= monthStart),
      referenceMonthlyBudget: currentDailyBudget !== null ? currentDailyBudget * daysInMonth : null,
      now,
    });
    forecastByCampaign.set(track.campaignId, forecast);
    ruleFindingsByCampaign.set(track.campaignId, [...findings, ...forecast.findings]);

    const totals = track.daily.reduce(
      (acc, d) => ({
        spend: acc.spend + d.spend,
        conversions: acc.conversions + d.conversions,
        value: acc.value + d.value,
        clicks: acc.clicks + (track.category === "traffic" ? d.conversions : 0),
      }),
      { spend: 0, conversions: 0, value: 0, clicks: 0 }
    );
    totalsByCampaign.set(track.campaignId, totals);
    allocationInputs.push({
      campaignId: track.campaignId,
      name: track.name,
      category: track.category,
      spend: totals.spend,
      conversions: totals.conversions,
      value: totals.value,
      clicks: totals.clicks,
      currentDailyBudget,
    });
  }

  const allocations =
    totalDailyBudget > 0
      ? allocateBudget(allocationInputs, totalDailyBudget, {
          roas: goals.sales?.roasTarget ?? null,
          cpl: goals.leads?.cpaTarget ?? null,
          cpc: goals.traffic?.cpaTarget ?? null,
        })
      : [];
  const allocationByCampaign = new Map(allocations.map((a) => [a.campaignId, a]));

  const metaItems: Array<{ campaignId: string; name: string; findings: BudgetFinding[] }> = [];
  const googleItems: Array<{ campaignId: string; name: string; findings: BudgetFinding[] }> = [];
  const campaignSnapshots: RecalculateResult["campaignSnapshots"] = [];
  const portfolioByCampaign = portfolioIdByCampaign();

  for (const track of activeSorted) {
    const ruleFindings = ruleFindingsByCampaign.get(track.campaignId) ?? [];
    const allocation = allocationByCampaign.get(track.campaignId);
    const findings = [...ruleFindings, ...(allocation?.findings ?? [])].sort(
      (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
    );
    if (findings.length > 0) {
      (track.platform === "meta" ? metaItems : googleItems).push({
        campaignId: track.campaignId,
        name: track.name,
        findings,
      });
    }
    const forecast = forecastByCampaign.get(track.campaignId);
    const totals = totalsByCampaign.get(track.campaignId);
    campaignSnapshots.push({
      platform: track.platform,
      campaignId: track.campaignId,
      name: track.name,
      category: track.category,
      currentDailyBudget: liveBudgetByCampaign.get(track.campaignId) ?? null,
      targetDailyBudget: allocation?.targetDailyBudget ?? 0,
      findingCount: findings.length,
      projectedSpendEom: forecast?.projectedSpend ?? 0,
      projectedResultEom: forecast
        ? track.category === "sales"
          ? forecast.projectedValue
          : forecast.projectedConversions
        : 0,
      deviationPct: forecast?.deviationPct ?? null,
      // Totales del periodo de baseline -- permiten reconstruir
      // CampaignAllocationInput[] sin releer presupuestos en vivo (ver
      // budgetCurve.ts / app/api/budget-navigator/curve/route.ts).
      spend: totals?.spend ?? 0,
      conversions: totals?.conversions ?? 0,
      value: totals?.value ?? 0,
      clicks: totals?.clicks ?? 0,
      portfolioId: portfolioByCampaign.get(`${track.platform}:${track.campaignId}`) ?? null,
    });
  }

  if (metaAccountId) persistFindings("meta", metaAccountId, metaItems);
  if (googleAccountId) persistFindings("google", googleAccountId, googleItems);

  const spendRow = metaAccountId
    ? (db
        .prepare(
          `SELECT COALESCE(SUM(spend),0) s FROM meta_ads_campaign_daily WHERE account_id = ? AND date >= ?`
        )
        .get(metaAccountId, monthStart) as { s: number })
    : { s: 0 };
  const costRow = googleAccountId
    ? (db
        .prepare(
          `SELECT COALESCE(SUM(cost),0) s FROM google_ads_campaign_daily WHERE account_id = ? AND date >= ?`
        )
        .get(googleAccountId, monthStart) as { s: number })
    : { s: 0 };
  const totalSpendMtd = (spendRow.s ?? 0) + (costRow.s ?? 0) + chatgptAdsSpend;

  // Forecast a nivel cuenta: gasto agregado de todas las campañas/plataformas
  // vs el presupuesto maestro. Solo se usa para las 3 columnas de cuenta; sus
  // `findings` no se persisten (el detalle por KPI ya vive en los findings
  // por campaña, donde la categoría sí está bien definida).
  const accountDaily = fetchAccountDailyTotals(
    metaAccountId,
    googleAccountId,
    chatgptAdsAuto ? getChatgptAccountId() : undefined,
    monthStart,
    isoDate(now)
  );
  const accountForecast = projectMonthEnd({
    name: "la cuenta",
    category: "sales",
    daily: accountDaily,
    referenceMonthlyBudget: monthlyBudget > 0 ? monthlyBudget : null,
    now,
  });
  // Capturado a mano no hay serie diaria: se suma lo gastado, sin ritmo.
  const projectedSpendEom = accountForecast.projectedSpend + (chatgptAdsAuto ? 0 : chatgptAdsSpend);

  const computedAt = now.toISOString();
  db.prepare(
    `INSERT INTO budget_navigator_state (id, monthly_budget, chatgpt_ads_spend, currency, computed_at, total_daily_budget, total_spend_mtd, campaign_snapshots, total_daily_run_rate, projected_spend_eom, projected_days_remaining)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       chatgpt_ads_spend = excluded.chatgpt_ads_spend,
       currency = excluded.currency, computed_at = excluded.computed_at,
       total_daily_budget = excluded.total_daily_budget, total_spend_mtd = excluded.total_spend_mtd,
       campaign_snapshots = excluded.campaign_snapshots,
       total_daily_run_rate = excluded.total_daily_run_rate,
       projected_spend_eom = excluded.projected_spend_eom,
       projected_days_remaining = excluded.projected_days_remaining`
  ).run(
    monthlyBudget,
    chatgptAdsSpend,
    currency,
    computedAt,
    totalDailyBudget,
    totalSpendMtd,
    JSON.stringify(campaignSnapshots),
    accountForecast.dailyRunRate,
    projectedSpendEom,
    accountForecast.daysRemaining
  );

  return {
    computedAt,
    monthlyBudget,
    chatgptAdsSpend,
    chatgptAdsAuto,
    currency,
    totalDailyBudget,
    totalSpendMtd,
    campaignSnapshots,
    totalDailyRunRate: accountForecast.dailyRunRate,
    projectedSpendEom,
    projectedDaysRemaining: accountForecast.daysRemaining,
  };
}

export interface BudgetNavigatorState extends RecalculateResult {
  isStale: boolean;
}

export function getBudgetNavigatorState(): BudgetNavigatorState | null {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM budget_navigator_state WHERE id = 1`).get() as
    | {
        monthly_budget: number;
        chatgpt_ads_spend: number;
        currency: string;
        computed_at: string | null;
        total_daily_budget: number;
        total_spend_mtd: number;
        campaign_snapshots: string;
        total_daily_run_rate: number;
        projected_spend_eom: number;
        projected_days_remaining: number;
      }
    | undefined;
  if (!row) return null;
  const computedAtMs = row.computed_at ? new Date(row.computed_at).getTime() : 0;
  // El gasto de ChatGPT se refresca con cada sync (cada hora), no solo al
  // recalcular: se sustituye en el total guardado para que no quede atrasado.
  const storedChatgpt = row.chatgpt_ads_spend ?? 0;
  const chatgpt = resolveChatgptAdsSpend(storedChatgpt);
  return {
    computedAt: row.computed_at ?? "",
    monthlyBudget: row.monthly_budget,
    chatgptAdsSpend: chatgpt.spend,
    chatgptAdsAuto: chatgpt.auto,
    currency: row.currency,
    totalDailyBudget: row.total_daily_budget,
    totalSpendMtd: row.total_spend_mtd - storedChatgpt + chatgpt.spend,
    campaignSnapshots: JSON.parse(row.campaign_snapshots || "[]"),
    totalDailyRunRate: row.total_daily_run_rate ?? 0,
    projectedSpendEom: row.projected_spend_eom ?? 0,
    projectedDaysRemaining: row.projected_days_remaining ?? 0,
    isStale: !row.computed_at || Date.now() - computedAtMs > STALE_MS,
  };
}

export function setMasterBudget(monthlyBudget: number, chatgptAdsSpend: number): void {
  const db = getDb();
  const current = db
    .prepare(`SELECT chatgpt_ads_spend, total_spend_mtd FROM budget_navigator_state WHERE id = 1`)
    .get() as { chatgpt_ads_spend: number; total_spend_mtd: number } | undefined;
  const currentChatgptAdsSpend = current?.chatgpt_ads_spend ?? 0;
  const currentTotalSpend = current?.total_spend_mtd ?? 0;
  const nextTotalSpend = current
    ? currentTotalSpend - currentChatgptAdsSpend + chatgptAdsSpend
    : chatgptAdsSpend;
  db.prepare(
    `INSERT INTO budget_navigator_state (id, monthly_budget, chatgpt_ads_spend, total_spend_mtd) VALUES (1, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       monthly_budget = excluded.monthly_budget,
       chatgpt_ads_spend = excluded.chatgpt_ads_spend,
       total_spend_mtd = excluded.total_spend_mtd`
  ).run(monthlyBudget, chatgptAdsSpend, nextTotalSpend);
}
