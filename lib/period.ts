/**
 * Periodo y comparación de la suite, en hora de Monterrey. El servidor corre
 * en UTC: con `new Date()` a secas, después de las 18:00 el día por omisión ya
 * era el siguiente y las horas salían 6 horas adelantadas.
 * Sin dependencias de servidor: lo usan páginas y componentes cliente.
 */
import { addDays, getPeriodLengthDays, type DateRange } from "./dateRanges";

export const TIMEZONE = "America/Monterrey";
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTHS_LONG = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Hoy (YYYY-MM-DD) en Monterrey. */
export function todayMx(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(now);
}

/** "24 nov"; con año si no es el año de hoy. */
export function fmtDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const year = Number(todayMx().slice(0, 4));
  return `${d} ${MONTHS[m - 1]}${y === year ? "" : ` ${y}`}`;
}

export function fmtRange(from: string, to: string): string {
  return from === to ? fmtDay(from) : `${fmtDay(from)} – ${fmtDay(to)}`;
}

export function monthName(date: string): string {
  return `${MONTHS_LONG[Number(date.slice(5, 7)) - 1]} de ${date.slice(0, 4)}`;
}

/** SQLite guarda datetime('now') en UTC sin marca de zona. */
export function parseDbTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "18:21" si es de hoy; si no, "22 dic, 18:21". */
export function fmtTime(value: string | Date | null | undefined): string {
  const d = value instanceof Date ? value : parseDbTime(value);
  if (!d) return "Nunca";
  const time = new Intl.DateTimeFormat("es-MX", {
    timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(d);
  const day = todayMx(d);
  return day === todayMx() ? time : `${fmtDay(day)}, ${time}`;
}

function shiftMonth(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Primer y último día del mes de `date` (offset en meses). */
export function monthRange(date: string, offset = 0): DateRange {
  const first = shiftMonth(`${date.slice(0, 7)}-01`, offset);
  return { dateFrom: first, dateTo: addDays(shiftMonth(first, 1), -1) };
}

export type PeriodPreset = "7" | "30" | "90" | "month" | "last-month";
export const PERIOD_PRESETS: Array<{ key: PeriodPreset; label: string }> = [
  { key: "7", label: "Últimos 7 días" },
  { key: "30", label: "Últimos 30 días" },
  { key: "90", label: "Últimos 90 días" },
  { key: "month", label: "Este mes" },
  { key: "last-month", label: "Mes pasado" },
];

export function presetRange(key: PeriodPreset, today = todayMx()): DateRange {
  if (key === "month") return { dateFrom: `${today.slice(0, 7)}-01`, dateTo: today };
  if (key === "last-month") return monthRange(today, -1);
  return { dateFrom: addDays(today, 1 - Number(key)), dateTo: today };
}

export function periodLabel(range: DateRange, today = todayMx()): string {
  const match = PERIOD_PRESETS.find((p) => {
    const r = presetRange(p.key, today);
    return r.dateFrom === range.dateFrom && r.dateTo === range.dateTo;
  });
  return match?.label ?? "Rango";
}

export type CompareKey = "previous" | "month" | "custom" | "none";

/**
 * Con qué se compara. Siempre con el mismo número de días: antes, "7 días
 * antes" comparaba 30 días contra 7 y todo salía disparado.
 */
export function compareRange(key: CompareKey, range: DateRange, customFrom?: string): DateRange | null {
  const days = getPeriodLengthDays(range.dateFrom, range.dateTo);
  if (key === "none") return null;
  const from =
    key === "month"
      ? shiftMonth(range.dateFrom, -1)
      : key === "custom" && customFrom && DATE_RE.test(customFrom)
        ? customFrom
        : addDays(range.dateFrom, -days);
  return { dateFrom: from, dateTo: addDays(from, days - 1) };
}

export interface Period extends DateRange {
  compareKey: CompareKey;
  compare: DateRange | null;
}

type Params = Record<string, string | string[] | undefined>;

/** Lee ?dateFrom&dateTo&comparePreset&compareFrom. Por omisión, últimos 30 días contra los 30 anteriores. */
export function resolvePeriod(sp: Params): Period {
  const get = (k: string) => {
    const v = sp[k];
    return typeof v === "string" && v.trim() !== "" ? v : undefined;
  };
  const date = (k: string) => {
    const v = get(k);
    return v && DATE_RE.test(v) ? v : undefined;
  };
  const base = presetRange("30");
  const a = date("dateFrom") ?? base.dateFrom;
  const b = date("dateTo") ?? base.dateTo;
  const range = a <= b ? { dateFrom: a, dateTo: b } : { dateFrom: b, dateTo: a };
  const raw = get("comparePreset");
  const compareKey: CompareKey = raw === "month" || raw === "custom" || raw === "none" ? raw : "previous";
  return { ...range, compareKey, compare: compareRange(compareKey, range, date("compareFrom")) };
}
