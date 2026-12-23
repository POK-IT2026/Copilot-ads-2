/** Sumas y métricas derivadas de las series diarias (reglas puras, cliente y servidor). */
import { fmtCount, fmtInt, fmtMoney, fmtPct, fmtPesos } from "./format";
import type { DayRow, PlatformSeries } from "./overview";

export interface Totals {
  spend: number;
  leads: number;
  messages: number;
  contacts: number;
  clicks: number;
  impressions: number;
  /** null = no se puede calcular (sin contactos o sin clics), que no es lo mismo que 0. */
  cpl: number | null;
  cpc: number | null;
  ctr: number | null;
}

export type MetricKey = "contacts" | "cpl" | "spend" | "cpc";

export const METRICS: Record<MetricKey, { label: string; money: boolean; additive: boolean; better: "up" | "down" | null }> = {
  contacts: { label: "Contactos", money: false, additive: true, better: "up" },
  cpl: { label: "Costo por contacto", money: true, additive: false, better: "down" },
  // Gastar más no es bueno ni malo por sí solo: va en gris.
  spend: { label: "Gasto", money: true, additive: true, better: null },
  cpc: { label: "Costo por clic", money: true, additive: false, better: "down" },
};

export function totals(rows: DayRow[]): Totals {
  const t = rows.reduce(
    (a, r) => ({
      spend: a.spend + r.spend,
      leads: a.leads + r.leads,
      messages: a.messages + r.messages,
      contacts: a.contacts + r.contacts,
      clicks: a.clicks + r.clicks,
      impressions: a.impressions + r.impressions,
    }),
    { spend: 0, leads: 0, messages: 0, contacts: 0, clicks: 0, impressions: 0 }
  );
  return {
    ...t,
    cpl: t.contacts > 0 ? t.spend / t.contacts : null,
    cpc: t.clicks > 0 ? t.spend / t.clicks : null,
    ctr: t.impressions > 0 ? (t.clicks / t.impressions) * 100 : null,
  };
}

export function fmtMetric(key: MetricKey, value: number | null): string {
  if (value === null) return "Sin dato";
  if (key === "contacts") return fmtCount(value);
  return key === "spend" ? fmtPesos(value) : fmtMoney(value);
}

/** La flecha dice si subió o bajó; el tono, si conviene. */
export interface Change {
  text: string;
  tone: "good" | "bad" | "flat";
  up: boolean;
}

export function change(current: number | null, previous: number | null, better: "up" | "down" | null): Change | null {
  if (current === null || previous === null) return null;
  if (previous === 0) return current === 0 ? null : { text: "Nuevo", tone: "flat", up: true };
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  if (Math.abs(pct) < 0.05) return { text: "Igual", tone: "flat", up: true };
  const up = pct > 0;
  return {
    text: `${up ? "▲" : "▼"} ${fmtPct(Math.abs(pct))}`,
    tone: better === null ? "flat" : up === (better === "up") ? "good" : "bad",
    up,
  };
}

export interface ChangeNote {
  platform: PlatformSeries["platform"];
  title: string;
  detail: string;
}

/** Frases de "Qué cambió": gasto contra contactos, y cuánto costó cada contacto de más. */
export function explainChange(series: PlatformSeries, name: string): ChangeNote | null {
  if (!series.connected || !series.previous) return null;
  const c = totals(series.current);
  const p = totals(series.previous);
  if (c.spend === 0 && p.spend === 0) return null;
  const spend = c.spend - p.spend;
  const base = { platform: series.platform };
  const clicks = `${fmtInt(c.clicks)} clics${c.cpc !== null ? ` a ${fmtMoney(c.cpc)}` : ""}.`;
  if (p.spend === 0) {
    return {
      ...base,
      title: `${name} arrancó con ${fmtPesos(c.spend)}`,
      detail: series.measured ? clicks : `${clicks} Sus conversiones todavía no se miden.`,
    };
  }
  const moved = `${name} gastó ${fmtPesos(Math.abs(spend))} ${spend < 0 ? "menos" : "más"}`;
  if (!series.measured || c.cpl === null || p.cpl === null) {
    return { ...base, title: moved, detail: series.measured ? clicks : `${clicks} Sus conversiones todavía no se miden.` };
  }
  const contacts = c.contacts - p.contacts;
  return {
    ...base,
    title: `${moved} y trajo ${fmtCount(Math.abs(contacts))} contactos ${contacts < 0 ? "menos" : "más"}`,
    detail:
      spend > 0 && contacts >= 1
        ? `Cada contacto adicional costó ${fmtMoney(spend / contacts)}, contra ${fmtMoney(p.cpl)} de antes.`
        : `Su costo por contacto pasó de ${fmtMoney(p.cpl)} a ${fmtMoney(c.cpl)}.`,
  };
}
