/** Plataformas de la suite: nombre, letra y color. Sin dependencias de servidor. */
export type PlatformKey = "meta" | "google" | "chatgpt";

export const PLATFORM_KEYS: PlatformKey[] = ["meta", "google", "chatgpt"];
export const PLATFORM_INFO: Record<PlatformKey, { name: string; short: string; letter: string; color: string; home: string }> = {
  meta: { name: "Meta Ads", short: "Meta", letter: "M", color: "#354EEC", home: "/meta-ads" },
  google: { name: "Google Ads", short: "Google", letter: "G", color: "#FFCE1F", home: "/google-ads" },
  chatgpt: { name: "ChatGPT Ads", short: "ChatGPT", letter: "C", color: "#1D2338", home: "/chatgpt-ads" },
};

const STATUS: Record<string, string> = {
  ACTIVE: "Activa",
  ENABLED: "Activa",
  PAUSED: "Pausada",
  CAMPAIGN_PAUSED: "Campaña pausada",
  ADSET_PAUSED: "Conjunto pausado",
  ARCHIVED: "Archivada",
  DELETED: "Eliminada",
  REMOVED: "Eliminada",
  IN_PROCESS: "En proceso",
  PENDING_REVIEW: "En revisión",
  DISAPPROVED: "Rechazada",
  WITH_ISSUES: "Con problemas",
  EXACT: "Exacta",
  PHRASE: "De frase",
  BROAD: "Amplia",
};
export function statusLabel(raw: string | null | undefined): string {
  if (!raw) return "Sin estado";
  return STATUS[raw.toUpperCase()] ?? raw;
}
export function isActiveStatus(raw: string | null | undefined): boolean {
  const s = (raw ?? "").toUpperCase();
  return s === "ACTIVE" || s === "ENABLED";
}

/** Objetivo de Meta o canal de Google, como se lo diríamos a alguien. */
export function campaignType(raw: string | null | undefined): string {
  const s = (raw ?? "").toUpperCase();
  if (!s) return "Sin tipo";
  if (s.includes("MESSAGE")) return "Mensajes";
  if (s.includes("LEAD")) return "Clientes potenciales";
  if (s.includes("ENGAGEMENT")) return "Interacción";
  if (s.includes("TRAFFIC") || s.includes("LINK_CLICK")) return "Tráfico";
  if (s.includes("SALE") || s.includes("CATALOG")) return "Ventas";
  if (s.includes("CONVERSION")) return "Conversiones";
  if (s.includes("AWARENESS") || s.includes("REACH") || s.includes("BRAND")) return "Reconocimiento";
  if (s.includes("SEARCH")) return "Búsqueda";
  if (s.includes("PERFORMANCE_MAX")) return "Máximo rendimiento";
  if (s.includes("DISPLAY")) return "Display";
  if (s.includes("DEMAND_GEN")) return "Generación de demanda";
  if (s.includes("VIDEO")) return "Video";
  if (s.includes("SHOPPING")) return "Shopping";
  return raw ?? "Sin tipo";
}
