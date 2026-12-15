import { gaqlSearch, googleAdsMutate } from "../google/api";
import {
  type AccountInfo,
  type EditorChanges,
  type EditorEntity,
  type EditorLevel,
  type PlatformAdapter,
} from "./types";

function num(id: string): string {
  if (!/^[0-9]+$/.test(id)) throw new Error(`Id inválido: ${id}`);
  return id;
}

/** Anuncios de Google: el id compuesto es "adGroupId~adId". */
function splitAdId(id: string): [string, string] {
  const [adGroupId, adId] = id.split("~");
  return [num(adGroupId ?? ""), num(adId ?? "")];
}

const AD_TYPE_LABELS: Record<string, string> = {
  RESPONSIVE_SEARCH_AD: "Anuncio de búsqueda responsivo",
  RESPONSIVE_DISPLAY_AD: "Anuncio de display responsivo",
  EXPANDED_TEXT_AD: "Anuncio de texto expandido",
  VIDEO_AD: "Anuncio de video",
  IMAGE_AD: "Anuncio de imagen",
};

function simpleStatus(s: string) {
  return s === "ENABLED" ? "active" : s === "PAUSED" ? "paused" : "other";
}

type Row = Record<string, Record<string, unknown> | undefined>;

export function createGoogleAdapter(customerId: string): PlatformAdapter {
  const cid = customerId.replace(/-/g, "").trim();
  let info: AccountInfo | null = null;

  async function account(): Promise<AccountInfo> {
    if (info) return info;
    const rows = (await gaqlSearch(cid, `SELECT customer.currency_code, customer.time_zone FROM customer`)) as Row[];
    info = {
      accountId: cid,
      currency: String(rows[0]?.customer?.currencyCode ?? "MXN"),
      timezone: String(rows[0]?.customer?.timeZone ?? "UTC"),
    };
    return info;
  }

  function campaignEntity(r: Row): EditorEntity {
    const c = r.campaign ?? {};
    const b = r.campaignBudget ?? {};
    const micros = Number(b.amountMicros) || 0;
    const shared = Boolean(b.explicitlyShared);
    const end = String(c.endDateTime ?? "");
    return {
      id: String(c.id ?? ""),
      level: "campaign",
      name: String(c.name ?? ""),
      nameEditable: true,
      status: simpleStatus(String(c.status ?? "")),
      rawStatus: String(c.status ?? ""),
      dailyBudget: micros > 0 ? micros / 1_000_000 : null,
      budgetEditable: micros > 0,
      budgetNote:
        micros <= 0
          ? "Sin presupuesto diario (presupuesto total o de cartera): edítalo en Google Ads."
          : shared
            ? "Presupuesto compartido: el cambio afecta a todas las campañas que lo usan."
            : undefined,
      endDate: /^\d{4}-\d{2}-\d{2}/.test(end) ? end.slice(0, 10) : null,
      endDateEditable: true,
      endDateClearable: false,
      hasChildren: true,
    };
  }

  function groupEntity(r: Row): EditorEntity {
    const g = r.adGroup ?? {};
    return {
      id: String(g.id ?? ""),
      level: "group",
      name: String(g.name ?? ""),
      nameEditable: true,
      status: simpleStatus(String(g.status ?? "")),
      rawStatus: String(g.status ?? ""),
      dailyBudget: null,
      budgetEditable: false,
      budgetNote: "En Google el presupuesto es de la campaña.",
      endDate: null,
      endDateEditable: false,
      endDateClearable: false,
      hasChildren: true,
    };
  }

  function adEntity(r: Row): EditorEntity {
    const aga = (r.adGroupAd ?? {}) as { status?: string; ad?: { id?: string; name?: string; type?: string } };
    const ad = aga.ad ?? {};
    const type = String(ad.type ?? "");
    return {
      id: `${r.adGroup?.id ?? ""}~${ad.id ?? ""}`,
      level: "ad",
      name: ad.name || `${AD_TYPE_LABELS[type] ?? type} #${ad.id ?? ""}`,
      // El nombre de la mayoría de anuncios de Google no se edita por API sin recrear el anuncio.
      nameEditable: false,
      status: simpleStatus(String(aga.status ?? "")),
      rawStatus: String(aga.status ?? ""),
      dailyBudget: null,
      budgetEditable: false,
      endDate: null,
      endDateEditable: false,
      endDateClearable: false,
      hasChildren: false,
    };
  }

  const CAMPAIGN_SELECT = `SELECT campaign.id, campaign.name, campaign.status, campaign.end_date_time,
      campaign_budget.amount_micros, campaign_budget.explicitly_shared FROM campaign`;
  const GROUP_SELECT = `SELECT ad_group.id, ad_group.name, ad_group.status, campaign.id FROM ad_group`;
  const AD_SELECT = `SELECT ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type,
      ad_group_ad.status, ad_group.id FROM ad_group_ad`;

  return {
    account,

    async list(level, parentId) {
      if (level === "campaign") {
        const rows = (await gaqlSearch(
          cid,
          `${CAMPAIGN_SELECT} WHERE campaign.status != 'REMOVED' ORDER BY campaign.name`
        )) as Row[];
        return rows.map(campaignEntity);
      }
      if (!parentId) throw new Error("Falta el id del nivel superior");
      if (level === "group") {
        const rows = (await gaqlSearch(
          cid,
          `${GROUP_SELECT} WHERE campaign.id = ${num(parentId)} AND ad_group.status != 'REMOVED' ORDER BY ad_group.name`
        )) as Row[];
        return rows.map(groupEntity);
      }
      const rows = (await gaqlSearch(
        cid,
        `${AD_SELECT} WHERE ad_group.id = ${num(parentId)} AND ad_group_ad.status != 'REMOVED'`
      )) as Row[];
      return rows.map(adEntity);
    },

    async get(level, id) {
      let rows: Row[];
      if (level === "campaign") {
        rows = (await gaqlSearch(cid, `${CAMPAIGN_SELECT} WHERE campaign.id = ${num(id)}`)) as Row[];
      } else if (level === "group") {
        rows = (await gaqlSearch(cid, `${GROUP_SELECT} WHERE ad_group.id = ${num(id)}`)) as Row[];
      } else {
        const [adGroupId, adId] = splitAdId(id);
        rows = (await gaqlSearch(
          cid,
          `${AD_SELECT} WHERE ad_group.id = ${adGroupId} AND ad_group_ad.ad.id = ${adId}`
        )) as Row[];
      }
      if (!rows[0]) throw new Error("No se encontró el elemento en Google Ads");
      return level === "campaign" ? campaignEntity(rows[0]) : level === "group" ? groupEntity(rows[0]) : adEntity(rows[0]);
    },

    async apply(level, entity, changes: EditorChanges) {
      const status =
        changes.status === undefined ? undefined : changes.status === "active" ? "ENABLED" : "PAUSED";

      if (level === "ad") {
        if (status === undefined) return;
        const [adGroupId, adId] = splitAdId(entity.id);
        await googleAdsMutate(cid, "adGroupAds", [
          {
            update: { resourceName: `customers/${cid}/adGroupAds/${adGroupId}~${adId}`, status },
            updateMask: "status",
          },
        ]);
        return;
      }

      const update: Record<string, string> = {};
      const mask: string[] = [];
      if (changes.name !== undefined) {
        update.name = changes.name;
        mask.push("name");
      }
      if (status !== undefined) {
        update.status = status;
        mask.push("status");
      }
      if (level === "campaign" && changes.endDate) {
        update.endDateTime = `${changes.endDate} 23:59:59`;
        mask.push("end_date_time");
      }

      // El presupuesto va primero: si falla, no se cambia nada más.
      if (level === "campaign" && changes.dailyBudget !== undefined) {
        const rows = (await gaqlSearch(
          cid,
          `SELECT campaign.campaign_budget FROM campaign WHERE campaign.id = ${num(entity.id)}`
        )) as Row[];
        const budgetResource = String(rows[0]?.campaign?.campaignBudget ?? "");
        if (!budgetResource) throw new Error("No se pudo leer el presupuesto de la campaña");
        await googleAdsMutate(cid, "campaignBudgets", [
          {
            update: { resourceName: budgetResource, amountMicros: String(Math.round(changes.dailyBudget * 1_000_000)) },
            updateMask: "amount_micros",
          },
        ]);
      }

      if (mask.length > 0) {
        const plural = level === "campaign" ? "campaigns" : "adGroups";
        await googleAdsMutate(cid, plural, [
          {
            update: { resourceName: `customers/${cid}/${plural}/${num(entity.id)}`, ...update },
            updateMask: mask.join(","),
          },
        ]);
      }
    },
  };
}
