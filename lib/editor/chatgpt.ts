import { chatgptGet, chatgptListAll, chatgptPost, getChatgptAdAccount } from "../chatgpt/api";
import { fmtMoney } from "../format";
import {
  endOfDayUnix,
  unixToLocalDate,
  type AccountInfo,
  type EditorChanges,
  type EditorEntity,
  type EditorLevel,
  type PlatformAdapter,
} from "./types";

/**
 * Docs: https://learn.chatgpt.com/ads/reference/resources/campaigns
 *  - Presupuesto en micros: budget.daily_spend_limit_micros / lifetime_spend_limit_micros.
 *  - Fechas: start_time / end_time en segundos Unix (null = sin fecha de fin).
 *  - Estados escribibles: "active" | "paused" ("archived" es irreversible y no se ofrece).
 *  - Los grupos de anuncios no tienen presupuesto: lo maneja la campaña.
 */

const PATHS: Record<EditorLevel, string> = {
  campaign: "/campaigns",
  group: "/ad_groups",
  ad: "/ads",
};

function idPath(id: string): string {
  if (!/^[A-Za-z0-9_\-]+$/.test(id)) throw new Error(`Id inválido: ${id}`);
  return id;
}

export function createChatgptAdapter(): PlatformAdapter {
  let info: AccountInfo | null = null;

  async function account(): Promise<AccountInfo> {
    if (info) return info;
    const acct = await getChatgptAdAccount();
    info = { accountId: acct.id, currency: acct.currency, timezone: acct.timezone };
    return info;
  }

  function toEntity(level: EditorLevel, raw: Record<string, unknown>, timezone: string): EditorEntity {
    const status = String(raw.status ?? "");
    const budget = (raw.budget ?? {}) as {
      daily_spend_limit_micros?: number | null;
      lifetime_spend_limit_micros?: number | null;
    };
    const daily = Number(budget.daily_spend_limit_micros) || 0;
    const lifetime = Number(budget.lifetime_spend_limit_micros) || 0;
    const endTime = raw.end_time;
    let budgetNote: string | undefined;
    if (level === "campaign" && daily <= 0) {
      budgetNote =
        lifetime > 0
          ? `Presupuesto total de ${fmtMoney(lifetime / 1_000_000)}: edítalo en Ads Manager.`
          : "Sin presupuesto diario.";
    } else if (level === "group") {
      budgetNote = "En ChatGPT Ads el presupuesto es de la campaña.";
    }
    return {
      id: String(raw.id ?? ""),
      level,
      name: String(raw.name ?? ""),
      nameEditable: true,
      status: status === "active" ? "active" : status === "paused" ? "paused" : "other",
      rawStatus: status,
      dailyBudget: level === "campaign" && daily > 0 ? daily / 1_000_000 : null,
      budgetEditable: level === "campaign" && daily > 0,
      budgetNote,
      endDate:
        level === "campaign" && typeof endTime === "number" && endTime > 0
          ? unixToLocalDate(endTime, timezone)
          : null,
      endDateEditable: level === "campaign",
      endDateClearable: level === "campaign",
      hasChildren: level !== "ad",
    };
  }

  return {
    account,

    async list(level, parentId) {
      const { timezone } = await account();
      if (level !== "campaign" && !parentId) throw new Error("Falta el id del nivel superior");
      const params =
        level === "group" ? { campaign_id: parentId } : level === "ad" ? { ad_group_id: parentId } : {};
      const rows = await chatgptListAll(PATHS[level], params);
      return rows
        .filter((r) => String(r.status ?? "") !== "archived")
        .map((r) => toEntity(level, r, timezone))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async get(level, id) {
      const { timezone } = await account();
      const raw = await chatgptGet(`${PATHS[level]}/${idPath(id)}`);
      return toEntity(level, raw, timezone);
    },

    async apply(level, entity, changes: EditorChanges) {
      const { timezone } = await account();
      const body: Record<string, unknown> = {};
      if (changes.name !== undefined) body.name = changes.name;
      if (changes.status !== undefined) body.status = changes.status;
      if (level === "campaign") {
        if (changes.dailyBudget !== undefined) {
          // La API pide el objeto budget completo: se manda solo el límite diario.
          body.budget = { daily_spend_limit_micros: Math.round(changes.dailyBudget * 1_000_000) };
        }
        if (changes.endDate !== undefined) {
          body.end_time = changes.endDate === null ? null : endOfDayUnix(changes.endDate, timezone);
        }
      }
      if (Object.keys(body).length === 0) return;
      await chatgptPost(`${PATHS[level]}/${idPath(entity.id)}`, body);
    },
  };
}
