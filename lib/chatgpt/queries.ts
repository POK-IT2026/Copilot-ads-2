import { getDb } from "../db";

/**
 * Cuenta de la última sincronización exitosa. La key está ligada a una sola
 * cuenta, así que si alguien cambia la key, los datos de la cuenta vieja
 * dejan de mostrarse en lugar de mezclarse.
 */
export function getChatgptAccountId(): string | undefined {
  const row = getDb()
    .prepare(
      `SELECT account_id FROM chatgpt_ads_sync_runs
       WHERE status = 'success' AND account_id <> ''
       ORDER BY id DESC LIMIT 1`
    )
    .get() as { account_id: string } | undefined;
  return row?.account_id;
}

export interface ChatgptKpis {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  cpc: number;
  cpm: number;
  cpa: number;
  currency: string;
}

export const EMPTY_CHATGPT_KPIS: ChatgptKpis = {
  spend: 0,
  impressions: 0,
  clicks: 0,
  conversions: 0,
  ctr: 0,
  cpc: 0,
  cpm: 0,
  cpa: 0,
  currency: "MXN",
};

export function getChatgptKpis(accountId: string, dateFrom: string, dateTo: string): ChatgptKpis {
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(spend),0) spend, COALESCE(SUM(impressions),0) impressions,
              COALESCE(SUM(clicks),0) clicks, COALESCE(SUM(conversions),0) conversions,
              MAX(currency) currency
       FROM chatgpt_ads_campaign_daily
       WHERE account_id = ? AND date BETWEEN ? AND ?`
    )
    .get(accountId, dateFrom, dateTo) as Omit<ChatgptKpis, "ctr" | "cpc" | "cpm" | "cpa">;
  return {
    ...row,
    currency: row.currency ?? "MXN",
    ctr: row.impressions > 0 ? (row.clicks / row.impressions) * 100 : 0,
    cpc: row.clicks > 0 ? row.spend / row.clicks : 0,
    cpm: row.impressions > 0 ? (row.spend / row.impressions) * 1000 : 0,
    cpa: row.conversions > 0 ? row.spend / row.conversions : 0,
  };
}

export interface ChatgptDailyPoint {
  date: string;
  spend: number;
  conversions: number;
  clicks: number;
}

export function getChatgptDailySeries(
  accountId: string,
  dateFrom: string,
  dateTo: string
): ChatgptDailyPoint[] {
  return getDb()
    .prepare(
      `SELECT date, SUM(spend) spend, SUM(conversions) conversions, SUM(clicks) clicks
       FROM chatgpt_ads_campaign_daily
       WHERE account_id = ? AND date BETWEEN ? AND ?
       GROUP BY date ORDER BY date`
    )
    .all(accountId, dateFrom, dateTo) as ChatgptDailyPoint[];
}

export interface ChatgptCampaignRow {
  campaign_id: string;
  name: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  cpc: number;
  cpm: number;
  cpa: number;
}

export function listChatgptCampaigns(
  accountId: string,
  dateFrom: string,
  dateTo: string
): ChatgptCampaignRow[] {
  return getDb()
    .prepare(
      `SELECT campaign_id,
              (SELECT d2.campaign_name FROM chatgpt_ads_campaign_daily d2
                WHERE d2.account_id = d.account_id AND d2.campaign_id = d.campaign_id
                ORDER BY d2.date DESC LIMIT 1) name,
              SUM(spend) spend, SUM(impressions) impressions, SUM(clicks) clicks,
              SUM(conversions) conversions,
              CASE WHEN SUM(impressions) > 0 THEN SUM(clicks) * 100.0 / SUM(impressions) ELSE 0 END ctr,
              CASE WHEN SUM(clicks) > 0 THEN SUM(spend) / SUM(clicks) ELSE 0 END cpc,
              CASE WHEN SUM(impressions) > 0 THEN SUM(spend) * 1000.0 / SUM(impressions) ELSE 0 END cpm,
              CASE WHEN SUM(conversions) > 0 THEN SUM(spend) / SUM(conversions) ELSE 0 END cpa
       FROM chatgpt_ads_campaign_daily d
       WHERE account_id = ? AND date BETWEEN ? AND ?
       GROUP BY account_id, campaign_id
       ORDER BY spend DESC`
    )
    .all(accountId, dateFrom, dateTo) as ChatgptCampaignRow[];
}

export interface ChatgptSyncRunRow {
  id: number;
  status: string;
  error: string | null;
  date_from: string;
  date_to: string;
  campaigns_rows: number;
  started_at: string;
  finished_at: string | null;
}

export function getLastChatgptSync(): ChatgptSyncRunRow | undefined {
  return getDb()
    .prepare(`SELECT * FROM chatgpt_ads_sync_runs ORDER BY id DESC LIMIT 1`)
    .get() as ChatgptSyncRunRow | undefined;
}

/** Gasto sincronizado desde `dateFrom` (p. ej. inicio de mes) hasta hoy. */
export function getChatgptSpendSince(accountId: string, dateFrom: string): number {
  const row = getDb()
    .prepare(
      `SELECT COALESCE(SUM(spend),0) s FROM chatgpt_ads_campaign_daily WHERE account_id = ? AND date >= ?`
    )
    .get(accountId, dateFrom) as { s: number };
  return row.s ?? 0;
}
