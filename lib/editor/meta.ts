import { metaGet, metaGetAll, metaPost } from "../meta/api";
import { fmtMoney } from "../format";
import {
  endOfDayUnix,
  type AccountInfo,
  type EditorChanges,
  type EditorEntity,
  type EditorLevel,
  type PlatformAdapter,
} from "./types";

// Monedas sin decimales: Meta expresa el presupuesto en la unidad entera.
const ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG",
  "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);

const FIELDS: Record<EditorLevel, string> = {
  campaign: "id,name,status,effective_status,daily_budget,lifetime_budget,stop_time",
  group: "id,name,status,effective_status,daily_budget,lifetime_budget,end_time",
  ad: "id,name,status,effective_status",
};

const HIDDEN = new Set(["ARCHIVED", "DELETED"]);

export function createMetaAdapter(accountId: string): PlatformAdapter {
  let info: AccountInfo | null = null;

  async function account(): Promise<AccountInfo> {
    if (info) return info;
    const raw = await metaGet(`/${accountId}`, { fields: "currency,timezone_name" });
    info = {
      accountId,
      currency: String(raw.currency ?? "MXN"),
      timezone: String(raw.timezone_name ?? "UTC"),
    };
    return info;
  }

  function money(minor: unknown, currency: string): number {
    const n = Number(minor) || 0;
    return ZERO_DECIMAL.has(currency) ? n : n / 100;
  }

  function toEntity(level: EditorLevel, raw: Record<string, unknown>, currency: string): EditorEntity {
    const status = String(raw.status ?? "");
    const daily = money(raw.daily_budget, currency);
    const lifetime = money(raw.lifetime_budget, currency);
    let budgetNote: string | undefined;
    if (level !== "ad" && daily <= 0) {
      if (lifetime > 0) budgetNote = `Presupuesto total de ${fmtMoney(lifetime)}: edítalo en Meta Ads Manager.`;
      else if (level === "group") budgetNote = "Usa el presupuesto de la campaña (CBO).";
      else budgetNote = "El presupuesto está en los conjuntos de anuncios.";
    }
    const end = String((level === "campaign" ? raw.stop_time : raw.end_time) ?? "");
    return {
      id: String(raw.id ?? ""),
      level,
      name: String(raw.name ?? ""),
      nameEditable: true,
      status: status === "ACTIVE" ? "active" : status === "PAUSED" ? "paused" : "other",
      rawStatus: String(raw.effective_status ?? status),
      dailyBudget: daily > 0 ? daily : null,
      budgetEditable: level !== "ad" && daily > 0,
      budgetNote,
      // Meta devuelve la fecha ya en la zona de la cuenta: "2026-11-18T23:59:00-0800".
      endDate: /^\d{4}-\d{2}-\d{2}/.test(end) ? end.slice(0, 10) : null,
      endDateEditable: level !== "ad",
      endDateClearable: false,
      hasChildren: level !== "ad",
    };
  }

  return {
    account,

    async list(level, parentId) {
      const { currency } = await account();
      const path =
        level === "campaign"
          ? `/${accountId}/campaigns`
          : level === "group"
            ? `/${parentId}/adsets`
            : `/${parentId}/ads`;
      if (level !== "campaign" && !parentId) throw new Error("Falta el id del nivel superior");
      const rows = await metaGetAll(path, { fields: FIELDS[level] });
      return rows
        .filter((r) => !HIDDEN.has(String(r.effective_status ?? r.status ?? "")))
        .map((r) => toEntity(level, r, currency))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async get(level, id) {
      const { currency } = await account();
      const raw = await metaGet(`/${id}`, { fields: FIELDS[level] });
      return toEntity(level, raw, currency);
    },

    async apply(level, entity, changes: EditorChanges) {
      const { currency, timezone } = await account();
      const body: Record<string, string> = {};
      if (changes.name !== undefined) body.name = changes.name;
      if (changes.status !== undefined) body.status = changes.status === "active" ? "ACTIVE" : "PAUSED";
      if (changes.dailyBudget !== undefined) {
        const minor = ZERO_DECIMAL.has(currency)
          ? Math.round(changes.dailyBudget)
          : Math.round(changes.dailyBudget * 100);
        body.daily_budget = String(minor);
      }
      if (changes.endDate) {
        body[level === "campaign" ? "stop_time" : "end_time"] = String(
          endOfDayUnix(changes.endDate, timezone)
        );
      }
      if (Object.keys(body).length === 0) return;
      await metaPost(`/${entity.id}`, body);
    },
  };
}
