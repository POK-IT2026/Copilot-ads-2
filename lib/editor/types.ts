/**
 * Tipos compartidos del editor de campañas (Meta, Google y ChatGPT Ads).
 *
 * Niveles genéricos:
 *  - campaign
 *  - group  -> Meta: conjunto de anuncios (ad set); Google y ChatGPT: grupo de anuncios
 *  - ad
 */

export type EditorPlatform = "meta" | "google" | "chatgpt";
export type EditorLevel = "campaign" | "group" | "ad";
export type SimpleStatus = "active" | "paused" | "other";

export const PLATFORM_LABELS: Record<EditorPlatform, string> = {
  meta: "Meta Ads",
  google: "Google Ads",
  chatgpt: "ChatGPT Ads",
};

export const LEVEL_LABELS: Record<EditorPlatform, Record<EditorLevel, string>> = {
  meta: { campaign: "Campaña", group: "Conjunto de anuncios", ad: "Anuncio" },
  google: { campaign: "Campaña", group: "Grupo de anuncios", ad: "Anuncio" },
  chatgpt: { campaign: "Campaña", group: "Grupo de anuncios", ad: "Anuncio" },
};

/** Estado en vivo de una campaña / grupo / anuncio, leído de la API. */
export interface EditorEntity {
  /** Id de la plataforma. En anuncios de Google es "adGroupId~adId". */
  id: string;
  level: EditorLevel;
  name: string;
  nameEditable: boolean;
  status: SimpleStatus;
  /** Estado tal como lo reporta la plataforma (p. ej. CAMPAIGN_PAUSED). */
  rawStatus: string;
  /** Presupuesto diario en unidades de la moneda (pesos, no centavos). */
  dailyBudget: number | null;
  budgetEditable: boolean;
  /** Por qué no se puede editar el presupuesto aquí (o aviso, p. ej. compartido). */
  budgetNote?: string;
  /** Fecha de fin (YYYY-MM-DD, en la zona horaria de la cuenta). */
  endDate: string | null;
  endDateEditable: boolean;
  endDateClearable: boolean;
  hasChildren: boolean;
}

export interface EditorChanges {
  name?: string;
  status?: "active" | "paused";
  dailyBudget?: number;
  /** null = quitar la fecha de fin (solo si la plataforma lo permite). */
  endDate?: string | null;
}

export interface ChangeLine {
  field: keyof EditorChanges;
  label: string;
  from: string;
  to: string;
}

export interface AccountInfo {
  accountId: string;
  currency: string;
  timezone: string;
}

export interface PlatformAdapter {
  account(): Promise<AccountInfo>;
  list(level: EditorLevel, parentId?: string): Promise<EditorEntity[]>;
  get(level: EditorLevel, id: string): Promise<EditorEntity>;
  /** Aplica cambios ya validados (solo campos que cambian y son editables). */
  apply(level: EditorLevel, entity: EditorEntity, changes: EditorChanges): Promise<void>;
}

// ---------------- Zona horaria ----------------

/** Hoy (YYYY-MM-DD) en una zona horaria IANA. */
export function todayInZone(timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** Fecha local (YYYY-MM-DD) de un instante Unix (segundos) en una zona horaria. */
export function unixToLocalDate(seconds: number, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(seconds * 1000));
  } catch {
    return new Date(seconds * 1000).toISOString().slice(0, 10);
  }
}

/** Desfase "+HH:MM" / "-HH:MM" de una zona horaria en una fecha dada. */
function zoneOffset(date: string, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      timeZoneName: "longOffset",
    }).formatToParts(new Date(`${date}T12:00:00Z`));
    const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const m = name.match(/GMT([+-]\d{2}):?(\d{2})?/);
    return m ? `${m[1]}:${m[2] ?? "00"}` : "+00:00";
  } catch {
    return "+00:00";
  }
}

/** Instante Unix (segundos) de las 23:59:00 de `date` en la zona horaria dada. */
export function endOfDayUnix(date: string, timezone: string): number {
  return Math.floor(Date.parse(`${date}T23:59:00${zoneOffset(date, timezone)}`) / 1000);
}
