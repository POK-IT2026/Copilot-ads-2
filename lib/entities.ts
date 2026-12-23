/** Filas de campañas, conjuntos, anuncios y palabras clave de Meta, Google y ChatGPT, con la misma forma. */
import { listChatgptCampaigns } from "./chatgpt/queries";
import type { DateRange } from "./dateRanges";
import {
  listGoogleAdGroups,
  listGoogleCampaigns,
  listGoogleKeywords,
  type GoogleEntityRow,
} from "./google/queries";
import { listMetaAds, listMetaAdsets, listMetaCampaigns, type MetaEntityRow } from "./meta/queries";
import type { Period } from "./period";
import { campaignType, isActiveStatus, statusLabel, type PlatformKey } from "./platforms";

export type EntityLevel = "campaign" | "group" | "ad" | "keyword";

export interface EntityRow {
  id: string;
  platform: PlatformKey;
  level: EntityLevel;
  name: string;
  /** Segundo renglón: tipo de campaña, o de qué campaña y conjunto viene. */
  context: string;
  status: string | null;
  active: boolean;
  spend: number;
  leads: number;
  messages: number;
  contacts: number;
  cpl: number | null;
  previousCpl: number | null;
  clicks: number;
  impressions: number;
  ctr: number;
  cpc: number | null;
  frequency: number | null;
  thumbnail: string | null;
  adGroupId: string | null;
}

const join = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(" › ");

function fromMeta(r: MetaEntityRow, level: EntityLevel, prev: Map<string, number | null>): EntityRow {
  return {
    id: r.id,
    platform: "meta",
    level,
    name: r.name,
    context: level === "campaign" ? campaignType(r.objective) : join(r.campaign_name, r.adset_name),
    status: statusLabel(r.status),
    active: isActiveStatus(r.status),
    spend: r.spend,
    leads: r.leads,
    messages: r.messages,
    contacts: r.results,
    cpl: r.cpl,
    previousCpl: prev.get(r.id) ?? null,
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    cpc: r.clicks > 0 ? r.cpc : null,
    frequency: r.frequency || null,
    thumbnail: r.thumbnail_url ?? null,
    adGroupId: null,
  };
}

function fromGoogle(r: GoogleEntityRow, level: EntityLevel, prev: Map<string, number | null>): EntityRow {
  const keyword = level === "keyword";
  return {
    id: keyword ? `${r.ad_group_id}~${r.id}` : r.id,
    platform: "google",
    level,
    name: r.name,
    context: level === "campaign" ? campaignType(r.extra) : keyword ? join(r.campaign_name, r.extra) : r.campaign_name,
    // En palabras clave, `status` trae la concordancia.
    status: statusLabel(r.status),
    active: keyword ? true : isActiveStatus(r.status),
    spend: r.cost,
    leads: r.conversions,
    messages: 0,
    contacts: r.conversions,
    cpl: r.conversions > 0 ? r.cpa : null,
    previousCpl: prev.get(keyword ? `${r.ad_group_id}~${r.id}` : r.id) ?? null,
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    cpc: r.clicks > 0 ? r.avg_cpc : null,
    frequency: null,
    thumbnail: null,
    adGroupId: r.ad_group_id ?? null,
  };
}

export function listEntities(platform: PlatformKey, level: EntityLevel, accountId: string, period: Period): EntityRow[] {
  if (!accountId) return [];
  if (platform === "meta") {
    const list = level === "campaign" ? listMetaCampaigns : level === "group" ? listMetaAdsets : listMetaAds;
    const load = (r: DateRange) => list(accountId, r.dateFrom, r.dateTo);
    const prev = new Map(period.compare ? load(period.compare).map((r) => [r.id, r.cpl]) : []);
    return load(period).map((r) => fromMeta(r, level, prev));
  }
  if (platform === "google") {
    const list = level === "campaign" ? listGoogleCampaigns : level === "group" ? listGoogleAdGroups : listGoogleKeywords;
    const load = (r: DateRange) => list(accountId, r.dateFrom, r.dateTo);
    const key = (r: GoogleEntityRow) => (level === "keyword" ? `${r.ad_group_id}~${r.id}` : r.id);
    const prev = new Map(
      period.compare ? load(period.compare).map((r) => [key(r), r.conversions > 0 ? r.cpa : null] as const) : []
    );
    return load(period).map((r) => fromGoogle(r, level, prev));
  }
  return listChatgptCampaigns(accountId, period.dateFrom, period.dateTo).map((r) => ({
    id: r.campaign_id,
    platform: "chatgpt",
    level: "campaign",
    name: r.name,
    context: "Campaña",
    status: null,
    active: true,
    spend: r.spend,
    leads: r.conversions,
    messages: 0,
    contacts: r.conversions,
    cpl: r.conversions > 0 ? r.cpa : null,
    previousCpl: null,
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    cpc: r.clicks > 0 ? r.cpc : null,
    frequency: null,
    thumbnail: null,
    adGroupId: null,
  }));
}
