/**
 * Editor de campañas: punto único para leer, previsualizar y aplicar
 * cambios en Meta, Google y ChatGPT Ads.
 *
 * Reglas de seguridad:
 *  - Siempre se lee el estado EN VIVO de la plataforma antes de calcular
 *    el cambio (nunca SQLite).
 *  - applyChanges vuelve a leer y compara contra lo que el usuario vio en
 *    la vista previa: si algo cambió entretanto, no aplica (conflicto).
 *  - Cada intento (éxito o error) queda en campaign_change_log.
 */

import { getDb } from "../db";
import { chatgptAdsConfigured, getGoogleAccounts, getMetaAccounts } from "../env";
import { fmtMoney } from "../format";
import { googleAdsConnected } from "../google/oauth";
import { createChatgptAdapter } from "./chatgpt";
import { createGoogleAdapter } from "./google";
import { createMetaAdapter } from "./meta";
import {
  todayInZone,
  type ChangeLine,
  type EditorChanges,
  type EditorEntity,
  type EditorLevel,
  type EditorPlatform,
  type PlatformAdapter,
} from "./types";

export * from "./types";

export function isPlatform(v: unknown): v is EditorPlatform {
  return v === "meta" || v === "google" || v === "chatgpt";
}
export function isLevel(v: unknown): v is EditorLevel {
  return v === "campaign" || v === "group" || v === "ad";
}

/** Plataformas con credenciales listas para el editor. */
export function availablePlatforms(): EditorPlatform[] {
  const out: EditorPlatform[] = [];
  if (getMetaAccounts().length > 0 && process.env.META_ACCESS_TOKEN) out.push("meta");
  if (googleAdsConnected() && getGoogleAccounts().length > 0) out.push("google");
  if (chatgptAdsConfigured()) out.push("chatgpt");
  return out;
}

export function getAdapter(platform: EditorPlatform): PlatformAdapter {
  if (platform === "meta") {
    const account = getMetaAccounts()[0];
    if (!account) throw new Error("No hay cuenta de Meta configurada (META_AD_ACCOUNT_IDS)");
    return createMetaAdapter(account);
  }
  if (platform === "google") {
    const account = getGoogleAccounts()[0];
    if (!account || !googleAdsConnected()) throw new Error("Google Ads no está conectado");
    return createGoogleAdapter(account);
  }
  if (!chatgptAdsConfigured()) throw new Error("Falta OPENAI_ADS_API_KEY en .env.local");
  return createChatgptAdapter();
}

const STATUS_LABEL = { active: "Activa", paused: "Pausada", other: "Otro" } as const;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Compara el estado en vivo con los cambios pedidos. Devuelve solo los
 * campos que realmente cambian y valida cada uno. Lanza Error si algo no
 * es válido o no es editable.
 */
export function diffChanges(
  platform: EditorPlatform,
  entity: EditorEntity,
  requested: EditorChanges,
  today: string
): { changes: EditorChanges; lines: ChangeLine[]; warnings: string[] } {
  const changes: EditorChanges = {};
  const lines: ChangeLine[] = [];
  const warnings: string[] = [];

  if (requested.name !== undefined) {
    const name = requested.name.trim();
    if (name !== entity.name) {
      if (!entity.nameEditable) throw new Error("El nombre de este elemento no se puede editar aquí");
      const min = platform === "chatgpt" ? 3 : 1;
      if (name.length < min || name.length > 400) {
        throw new Error(`El nombre debe tener entre ${min} y 400 caracteres`);
      }
      changes.name = name;
      lines.push({ field: "name", label: "Nombre", from: entity.name, to: name });
    }
  }

  if (requested.status !== undefined && requested.status !== entity.status) {
    if (requested.status !== "active" && requested.status !== "paused") throw new Error("Estado inválido");
    changes.status = requested.status;
    lines.push({
      field: "status",
      label: "Estado",
      from: `${STATUS_LABEL[entity.status]} (${entity.rawStatus})`,
      to: STATUS_LABEL[requested.status],
    });
    if (requested.status === "active") {
      warnings.push("Al activar, empieza a gastar de inmediato si el nivel superior también está activo.");
    }
  }

  if (requested.dailyBudget !== undefined) {
    const budget = Math.round(Number(requested.dailyBudget) * 100) / 100;
    if (entity.dailyBudget === null || Math.abs(budget - entity.dailyBudget) >= 0.005) {
      if (!entity.budgetEditable) {
        throw new Error(entity.budgetNote ?? "El presupuesto de este elemento no se puede editar aquí");
      }
      if (!Number.isFinite(budget) || budget < 1) throw new Error("El presupuesto diario debe ser de al menos 1");
      changes.dailyBudget = budget;
      lines.push({
        field: "dailyBudget",
        label: "Presupuesto diario",
        from: entity.dailyBudget === null ? "—" : fmtMoney(entity.dailyBudget),
        to: fmtMoney(budget),
      });
      if (entity.dailyBudget && Math.abs(budget - entity.dailyBudget) / entity.dailyBudget > 0.5) {
        warnings.push("El presupuesto cambia más de 50%: en Meta y Google puede reiniciar el aprendizaje.");
      }
      if (entity.budgetNote) warnings.push(entity.budgetNote);
    }
  }

  if (requested.endDate !== undefined && requested.endDate !== entity.endDate) {
    if (!entity.endDateEditable) throw new Error("La fecha de fin de este elemento no se puede editar aquí");
    if (requested.endDate === null) {
      if (!entity.endDateClearable) throw new Error("En esta plataforma no se puede quitar la fecha de fin desde aquí");
    } else {
      if (!DATE_RE.test(requested.endDate)) throw new Error("La fecha de fin debe tener formato YYYY-MM-DD");
      if (requested.endDate < today) throw new Error("La fecha de fin no puede estar en el pasado");
    }
    changes.endDate = requested.endDate;
    lines.push({
      field: "endDate",
      label: "Fecha de fin",
      from: entity.endDate ?? "Sin fecha",
      to: requested.endDate ?? "Sin fecha",
    });
  }

  return { changes, lines, warnings };
}

export interface PreviewResult {
  entity: EditorEntity;
  lines: ChangeLine[];
  warnings: string[];
}

export async function previewChanges(
  platform: EditorPlatform,
  level: EditorLevel,
  id: string,
  requested: EditorChanges
): Promise<PreviewResult> {
  const adapter = getAdapter(platform);
  const [entity, account] = await Promise.all([adapter.get(level, id), adapter.account()]);
  const { lines, warnings } = diffChanges(platform, entity, requested, todayInZone(account.timezone));
  return { entity, lines, warnings };
}

export class ConflictError extends Error {}

export async function applyChanges(
  platform: EditorPlatform,
  level: EditorLevel,
  id: string,
  requested: EditorChanges,
  /** Las líneas que el usuario confirmó en la vista previa. */
  confirmed: ChangeLine[]
): Promise<{ entity: EditorEntity; lines: ChangeLine[] }> {
  const adapter = getAdapter(platform);
  const [entity, account] = await Promise.all([adapter.get(level, id), adapter.account()]);
  const { changes, lines } = diffChanges(platform, entity, requested, todayInZone(account.timezone));

  const signature = (ls: ChangeLine[]) => JSON.stringify(ls.map((l) => [l.field, l.from, l.to]));
  if (signature(lines) !== signature(confirmed)) {
    throw new ConflictError(
      "El elemento cambió desde la vista previa (alguien lo editó o se actualizó). Revisa los cambios otra vez."
    );
  }
  if (lines.length === 0) return { entity, lines };

  const log = getDb().prepare(
    `INSERT INTO campaign_change_log (platform, account_id, level, entity_id, entity_name, changes, status, error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  try {
    await adapter.apply(level, entity, changes);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.run(platform, account.accountId, level, entity.id, entity.name, JSON.stringify(lines), "error", message);
    throw err;
  }
  log.run(platform, account.accountId, level, entity.id, entity.name, JSON.stringify(lines), "success", null);

  // Releer para mostrar el estado final real (si falla la lectura, el cambio ya se aplicó).
  const updated = await adapter.get(level, id).catch(() => entity);
  return { entity: updated, lines };
}

export interface ChangeLogRow {
  id: number;
  platform: EditorPlatform;
  account_id: string;
  level: EditorLevel;
  entity_id: string;
  entity_name: string;
  changes: ChangeLine[];
  status: "success" | "error";
  error: string | null;
  created_at: string;
}

export function listChangeLog(limit = 50): ChangeLogRow[] {
  const rows = getDb()
    .prepare(`SELECT * FROM campaign_change_log ORDER BY id DESC LIMIT ?`)
    .all(limit) as Array<Omit<ChangeLogRow, "changes"> & { changes: string }>;
  return rows.map((r) => ({ ...r, changes: JSON.parse(r.changes || "[]") as ChangeLine[] }));
}
