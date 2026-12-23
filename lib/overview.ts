/**
 * Datos del Resumen: una serie diaria por plataforma, completa (los días sin
 * gasto van en 0), para el periodo y para el periodo con el que se compara.
 * Los indicadores, las tarjetas y la gráfica salen de la misma serie: así
 * siempre cuadran entre sí.
 */
import { getChatgptAccountId } from "./chatgpt/queries";
import { addDays, getPeriodLengthDays, type DateRange } from "./dateRanges";
import { getDb } from "./db";
import { chatgptAdsConfigured, getGoogleAccounts, getMetaAccounts } from "./env";
import { googleAdsConnected } from "./google/oauth";
import type { Period } from "./period";
import type { PlatformKey } from "./platforms";

export interface DayRow {
  date: string;
  spend: number;
  leads: number;
  messages: number;
  contacts: number;
  clicks: number;
  impressions: number;
}

export interface PlatformSeries {
  platform: PlatformKey;
  connected: boolean;
  /** false = la plataforma no reporta conversiones: su costo por contacto no existe, no es 0. */
  measured: boolean;
  current: DayRow[];
  previous: DayRow[] | null;
}

const SQL: Record<PlatformKey, string> = {
  meta: `SELECT date, SUM(spend) spend, SUM(leads) leads, SUM(messages) messages, SUM(results) contacts,
                SUM(clicks) clicks, SUM(impressions) impressions
         FROM meta_ads_campaign_daily WHERE account_id = ? AND date BETWEEN ? AND ? GROUP BY date`,
  google: `SELECT date, SUM(cost) spend, SUM(conversions) leads, 0 messages, SUM(conversions) contacts,
                  SUM(clicks) clicks, SUM(impressions) impressions
           FROM google_ads_campaign_daily WHERE account_id = ? AND date BETWEEN ? AND ? GROUP BY date`,
  chatgpt: `SELECT date, SUM(spend) spend, SUM(conversions) leads, 0 messages, SUM(conversions) contacts,
                   SUM(clicks) clicks, SUM(impressions) impressions
            FROM chatgpt_ads_campaign_daily WHERE account_id = ? AND date BETWEEN ? AND ? GROUP BY date`,
};

export function accountFor(platform: PlatformKey, requested?: string): string {
  const pick = (accounts: string[]) => (requested && accounts.includes(requested) ? requested : accounts[0] ?? "");
  if (platform === "meta") return pick(getMetaAccounts());
  if (platform === "google") return googleAdsConnected() ? pick(getGoogleAccounts()) : "";
  return chatgptAdsConfigured() ? getChatgptAccountId() ?? "" : "";
}

function daily(platform: PlatformKey, accountId: string, range: DateRange): DayRow[] {
  const rows = getDb().prepare(SQL[platform]).all(accountId, range.dateFrom, range.dateTo) as DayRow[];
  const byDate = new Map(rows.map((r) => [r.date, r]));
  return Array.from({ length: getPeriodLengthDays(range.dateFrom, range.dateTo) }, (_, i) => {
    const date = addDays(range.dateFrom, i);
    const r = byDate.get(date);
    return {
      date,
      spend: r?.spend ?? 0,
      leads: r?.leads ?? 0,
      messages: r?.messages ?? 0,
      contacts: r?.contacts ?? 0,
      clicks: r?.clicks ?? 0,
      impressions: r?.impressions ?? 0,
    };
  });
}

function measured(platform: PlatformKey, accountId: string): boolean {
  if (platform !== "chatgpt") return true;
  const row = getDb()
    .prepare(`SELECT COALESCE(SUM(conversions),0) c FROM chatgpt_ads_campaign_daily WHERE account_id = ?`)
    .get(accountId) as { c: number };
  return row.c > 0;
}

export function getPlatformSeries(platform: PlatformKey, period: Period, requestedAccount?: string): PlatformSeries {
  const accountId = accountFor(platform, requestedAccount);
  if (!accountId) return { platform, connected: false, measured: false, current: [], previous: null };
  return {
    platform,
    connected: true,
    measured: measured(platform, accountId),
    current: daily(platform, accountId, period),
    previous: period.compare ? daily(platform, accountId, period.compare) : null,
  };
}
