/**
 * Alertas: las recomendaciones que genera cada sincronización, juntas por
 * campaña y escritas en español claro. Una campaña cara arrastra a sus
 * conjuntos y anuncios: antes salían 7 avisos sueltos del mismo problema.
 */
import { getDb } from "./db";
import { FALLBACK, QUIET_DAYS, RULES, type AlertKind, type Rule } from "./alertRules";
import { fmtInt, fmtMoney, fmtPct, fmtPesos } from "./format";
import { accountFor } from "./overview";
import { isActiveStatus } from "./platforms";
import { availableActionsFor, type ActionKey, type Platform } from "./recommendationActionRules";
import type { RecommendationRow } from "./meta/queries";

export type AlertStatus = "pending" | "done" | "discarded";

const KIND_RANK: Record<AlertKind, number> = { bad: 0, warn: 1, good: 2 };
const LEVEL_RANK: Record<string, number> = { campaign: 0, adset: 1, ad_group: 1, ad: 2, keyword: 2 };

interface Snapshot {
  dateFrom?: string;
  dateTo?: string;
  spend?: number;
  cost?: number;
  impressions?: number;
  clicks?: number;
  ctr?: number;
  results?: number;
  conversions?: number;
  conversions_value?: number;
  cpl?: number;
  cpa?: number;
  roas?: number;
  frequency?: number;
  account_avg?: { ctr?: number; cpl?: number; cpc?: number; roas?: number };
}

export interface AlertFigures {
  spend: number;
  contacts: number;
  cpl: number | null;
  ctr: number;
}

export interface AlertItem {
  id: number;
  level: string;
  entityId: string;
  name: string;
  title: string;
  figures: AlertFigures | null;
  tag: string;
}

/** Lo que cambian las acciones: la campaña, o el conjunto o anuncio que tiene el problema. */
export interface AlertTarget {
  level: string;
  name: string;
  figures: AlertFigures | null;
}

export interface AlertGroup {
  key: string;
  platform: Platform;
  campaignId: string;
  name: string;
  /** false = la campaña (o lo que tiene el aviso) ya está pausada: no gasta y no urge. */
  active: boolean;
  tag: string;
  kind: AlertKind;
  title: string;
  detail: string;
  todo: string;
  figures: AlertFigures | null;
  /** null = no se arregla en una campaña sino en la medición de la plataforma. */
  target: AlertTarget | null;
  /** Avisos que se juntaron: todos se atienden con una sola decisión. */
  ids: number[];
  /** Conjuntos y anuncios con el mismo problema. */
  children: AlertItem[];
  actions: Array<{ id: number; action: ActionKey; entity: string }>;
  range: { dateFrom: string; dateTo: string } | null;
  note: string | null;
  resolvedAt: string | null;
}

/** Los textos guardados citan el nombre y usan siglas: aquí se quitan. */
export function plainDetail(detail: string, name: string): string {
  let t = detail.trim();
  const quoted = `"${name}" `;
  if (t.startsWith(quoted)) t = t.slice(quoted.length);
  // Lo que sigue al primer punto es el consejo, que ya sale en "Qué hacer".
  t = t.split(". ")[0].replace(/\.?$/, ".");
  t = t
    .replaceAll(`"${name}"`, "esta campaña")
    .replace(/\bCPL\b|\bCPA\b/g, "costo por contacto")
    .replace(/\bCPC\b/g, "costo por clic")
    .replace(/\bROAS\b/g, "retorno")
    .replace(/(\d)%/g, "$1\u00a0%")
    .replace(/\bmaestro\b/g, "del mes");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function parse(raw: string): Snapshot {
  try {
    return JSON.parse(raw) as Snapshot;
  } catch {
    return {};
  }
}

function figuresOf(s: Snapshot): AlertFigures | null {
  const spend = s.spend ?? s.cost;
  if (spend === undefined || s.impressions === undefined) return null;
  const contacts = s.results ?? s.conversions ?? 0;
  return { spend, contacts, cpl: contacts > 0 ? spend / contacts : null, ctr: s.ctr ?? 0 };
}

/** Sin valor por contacto, el "buen retorno" solo dice que los contactos salen baratos. */
const ruleOf = (row: RecommendationRow, s: Snapshot): Rule =>
  RULES[row.rule === "top_performer" && withoutValue(s) ? "top_cpl" : row.rule] ?? FALLBACK;

function explain(row: RecommendationRow, s: Snapshot, platform: string): string {
  const f = figuresOf(s);
  const avg = s.account_avg ?? {};
  if (f) {
    const times = (v: number) => v.toLocaleString("es-MX", { maximumFractionDigits: 1 });
    switch (row.rule) {
      case "high_cpl":
      case "high_cpa":
        if (f.cpl && avg.cpl) return `Cuesta ${fmtMoney(f.cpl)} por contacto, ${times(f.cpl / avg.cpl)} veces el promedio de ${platform} (${fmtMoney(avg.cpl)}).`;
        break;
      case "top_cpl":
      case "top_performer":
        if (row.rule === "top_performer" && !withoutValue(s)) return `Regresa ${fmtMoney(s.roas)} en ventas por cada peso, con ${fmtPesos(f.spend)} de gasto.`;
        if (f.cpl && avg.cpl) return `Trae contactos a ${fmtMoney(f.cpl)}; el promedio de ${platform} es ${fmtMoney(avg.cpl)}.`;
        break;
      case "high_spend_no_purchases":
        return `Gastó ${fmtPesos(f.spend)} sin ventas registradas.`;
      case "high_spend_no_results":
        return `Gastó ${fmtPesos(f.spend)} sin un solo formulario ni mensaje.`;
      case "high_spend_no_clicks":
        return `Gastó ${fmtPesos(f.spend)} sin clics.`;
      case "low_roas":
        return `Regresa ${fmtMoney(s.roas)} en ventas por cada peso, con ${fmtPesos(f.spend)} de gasto.`;
      case "low_ctr":
        return `Solo ${fmtPct(f.ctr, 2)} de quienes lo ven hace clic, con ${fmtInt(s.impressions)} impresiones.`;
      case "high_frequency":
        return `Cada persona lo ha visto ${times(s.frequency ?? 0)} veces y hace menos clic que el promedio (${fmtPct(f.ctr, 2)} contra ${fmtPct(avg.ctr ?? 0, 2)}).`;
      case "high_cpc":
      case "top_cpc":
        if (s.clicks && avg.cpc) return `Cada clic cuesta ${fmtMoney(f.spend / s.clicks)}; el promedio de ${platform} es ${fmtMoney(avg.cpc)}.`;
        break;
    }
  }
  const [first, second] = row.detail.match(/\$[\d,]+(\.\d+)?/g) ?? [];
  if (row.rule === "bn_below_target" && second) return `Tiene ${first} al día; por lo que rinde, le tocarían cerca de ${second}.`;
  if (row.rule === "bn_above_target" && second) return `Tiene ${first} al día; por lo que rinde, le tocarían cerca de ${second}.`;
  if (row.rule === "bn_sustained_cpa" && first) return `Lleva 3 días seguidos con un costo de más de 1.5 veces el promedio (${first}).`;
  return plainDetail(row.detail, row.entity_name);
}

/**
 * Trae contactos, pero Google no sabe cuánto valen: los manda en 0 o en $1, el
 * valor con el que se crea una conversión. El retorno sale en casi nada y todas
 * las campañas caían en "retorno bajo". No es un problema de la campaña sino de
 * la medición: va en una sola alerta.
 */
export function withoutValue(s: { conversions?: number; conversions_value?: number; roas?: number }): boolean {
  const contacts = s.conversions ?? 0;
  if (contacts <= 0) return false;
  return (s.conversions_value ?? 0) <= contacts || (s.roas ?? 0) < 0.01;
}

function withoutValueGroup(platform: Platform, rows: RecommendationRow[]): AlertGroup {
  const label = platform === "meta" ? "Meta" : "Google";
  const campaigns = rows.filter((r) => r.level === "campaign");
  const snapshots = campaigns.map((r) => parse(r.kpi_snapshot));
  const range = snapshots[0];
  const contacts = snapshots.reduce((a, s) => a + (s.conversions ?? 0), 0);
  const each = snapshots.reduce((a, s) => a + (s.conversions_value ?? 0), 0) / contacts;
  return {
    key: `${platform}:sin-valor${rows[0].resolved_at ? `:${rows[0].resolved_at}` : ""}`,
    platform,
    campaignId: "",
    name: `Conversiones de ${label} sin valor`,
    active: true,
    tag: "Medición",
    kind: "warn",
    title: "El retorno no dice cuánto se vendió",
    detail: `${campaigns.length === 1 ? "Una campaña trae" : `${campaigns.length} campañas traen`} contactos, pero ${label} ${
      each >= 0.005 ? `cuenta cada uno como ${fmtMoney(each)} de venta` : "no registra cuánto vale cada uno"
    }: no se puede saber qué regresa cada peso.`,
    todo: `Ponle valor a la conversión en ${label} Ads; con la cuenta de abajo sacas uno a partir de tus ventas. Mientras tanto, compáralas por su costo por contacto.`,
    figures: null,
    target: null,
    ids: rows.map((r) => r.id),
    children: campaigns.map((r) => ({
      id: r.id,
      level: r.level,
      entityId: r.entity_id,
      name: r.entity_name,
      title: "Sin valor de conversión",
      figures: figuresOf(parse(r.kpi_snapshot)),
      tag: "Medición",
    })),
    actions: [],
    range: range.dateFrom && range.dateTo ? { dateFrom: range.dateFrom, dateTo: range.dateTo } : null,
    note: rows[0].note,
    resolvedAt: rows[0].resolved_at,
  };
}

const TABLE: Record<Platform, string> = { meta: "meta_ads_recommendations", google: "google_ads_recommendations" };

export interface Entity {
  campaignId: string;
  campaignName: string;
  active: boolean;
}

/** De qué campaña cuelga cada conjunto, grupo y anuncio, y si sigue encendido en su último día con datos. */
export function entities(platform: Platform, accountId: string): Map<string, Entity> {
  const levels: Array<[string, string, string]> =
    platform === "meta"
      ? [
          ["campaign", "meta_ads_campaign_daily", "campaign_id"],
          ["adset", "meta_ads_adset_daily", "adset_id"],
          ["ad", "meta_ads_ad_daily", "ad_id"],
        ]
      : [
          ["campaign", "google_ads_campaign_daily", "campaign_id"],
          ["ad_group", "google_ads_adgroup_daily", "ad_group_id"],
        ];
  const out = new Map<string, Entity>();
  for (const [level, table, id] of levels) {
    // SQLite toma las demás columnas del renglón con el MAX(date).
    const rows = getDb()
      .prepare(`SELECT ${id} id, campaign_id, campaign_name, status, MAX(date) FROM ${table} WHERE account_id = ? GROUP BY ${id}`)
      .all(accountId) as Array<{ id: string; campaign_id: string; campaign_name: string; status: string | null }>;
    for (const r of rows) {
      out.set(`${level}:${r.id}`, {
        campaignId: String(r.campaign_id),
        campaignName: r.campaign_name,
        active: !r.status || isActiveStatus(r.status),
      });
    }
  }
  return out;
}

function loadRows(platform: Platform, accountId: string, status: AlertStatus): RecommendationRow[] {
  const quiet =
    status === "pending"
      ? `AND NOT EXISTS (SELECT 1 FROM ${TABLE[platform]} x
           WHERE x.account_id = r.account_id AND x.entity_id = r.entity_id AND x.rule = r.rule
             AND x.status <> 'pending' AND x.resolved_at >= datetime('now', '-${QUIET_DAYS} days'))`
      : "";
  return getDb()
    .prepare(`SELECT * FROM ${TABLE[platform]} r WHERE account_id = ? AND status = ? ${quiet} ORDER BY id DESC LIMIT 2000`)
    .all(accountId, status) as RecommendationRow[];
}

const rank = (r: RecommendationRow) =>
  KIND_RANK[(RULES[r.rule] ?? FALLBACK).kind] * 10 + (LEVEL_RANK[r.level] ?? 3) + (r.priority === "high" ? 0 : 0.5) +
  // Entre dos del mismo peso manda la del periodo completo, que trae sus cifras.
  (r.rule.startsWith("bn_") ? 0.2 : 0);

export function getAlertGroups(status: AlertStatus, only?: Platform): AlertGroup[] {
  const groups: AlertGroup[] = [];
  for (const platform of ["meta", "google"] as const) {
    if (only && only !== platform) continue;
    const accountId = accountFor(platform);
    if (!accountId) continue;
    const rows = loadRows(platform, accountId, status);
    if (rows.length === 0) continue;
    const known = entities(platform, accountId);
    const byKey = new Map<string, { entity: Entity; rows: RecommendationRow[] }>();
    const blind = new Map<string, RecommendationRow[]>();
    for (const row of rows) {
      const own = known.get(`${row.level}:${row.entity_id}`) ?? {
        campaignId: row.entity_id,
        campaignName: row.entity_name,
        active: true,
      };
      const active = own.active && (known.get(`campaign:${own.campaignId}`)?.active ?? true);
      const entity = { ...own, active };
      const measuring = row.rule === "low_roas";
      // De Meta la suite no toma el valor de venta: ese aviso salía siempre. Sus campañas se juzgan por costo por contacto.
      if (measuring && platform === "meta" && status === "pending") continue;
      if (measuring && withoutValue(parse(row.kpi_snapshot))) {
        const when = row.resolved_at ?? "";
        if (active || status !== "pending") blind.set(when, [...(blind.get(when) ?? []), row]);
        continue;
      }
      // Lo ya atendido se junta por cada vez que se atendió.
      const key = `${platform}:${own.campaignId}${status === "pending" ? (active ? "" : ":pausada") : `:${row.resolved_at}`}`;
      const g = byKey.get(key);
      if (g) g.rows.push(row);
      else byKey.set(key, { entity, rows: [row] });
    }
    for (const [key, g] of byKey) groups.push(toGroup(key, platform, g.entity, g.rows));
    for (const list of blind.values()) {
      if (list.some((r) => r.level === "campaign")) groups.push(withoutValueGroup(platform, list));
    }
  }
  return groups.sort((a, b) =>
    status === "pending"
      ? KIND_RANK[a.kind] - KIND_RANK[b.kind] || (b.figures?.spend ?? 0) - (a.figures?.spend ?? 0)
      : (b.resolvedAt ?? "").localeCompare(a.resolvedAt ?? "")
  );
}

function toGroup(key: string, platform: Platform, parent: Entity, rows: RecommendationRow[]): AlertGroup {
  const sorted = [...rows].sort((a, b) => rank(a) - rank(b));
  const main = sorted[0];
  const snapshots = new Map(sorted.map((r) => [r.id, parse(r.kpi_snapshot)]));
  const rule = ruleOf(main, snapshots.get(main.id)!);
  const label = platform === "meta" ? "Meta" : "Google";
  const own = sorted.find((r) => r.level === "campaign" && figuresOf(snapshots.get(r.id)!));
  const mainSnapshot = snapshots.get(main.id)!;

  const actions: AlertGroup["actions"] = [];
  for (const r of parent.active ? sorted : []) {
    // En una campaña cara no se ofrece subir presupuesto, aunque otra regla lo sugiera.
    if (ruleOf(r, snapshots.get(r.id)!).kind !== rule.kind || r.level !== main.level || r.entity_id !== main.entity_id) continue;
    for (const action of availableActionsFor(platform, r.level, r.rule)) {
      if (!actions.some((a) => a.action === action)) actions.push({ id: r.id, action, entity: r.entity_name });
    }
  }
  actions.sort((a, b) => Number(a.action === "pause") - Number(b.action === "pause"));

  const children: AlertItem[] = [];
  for (const r of sorted) {
    if (r.level === "campaign" || children.some((c) => c.entityId === r.entity_id)) continue;
    const own = ruleOf(r, snapshots.get(r.id)!);
    children.push({
      id: r.id,
      level: r.level,
      entityId: r.entity_id,
      name: r.entity_name,
      title: own.title,
      figures: figuresOf(snapshots.get(r.id)!),
      tag: own.tag,
    });
  }
  const dated = [...snapshots.values()].find((s) => s.dateFrom && s.dateTo);

  return {
    key,
    platform,
    campaignId: parent.campaignId,
    name: parent.campaignName,
    active: parent.active,
    tag: rule.tag,
    kind: rule.kind,
    title: rule.title,
    detail:
      main.level === "campaign"
        ? explain(main, mainSnapshot, label)
        : `${main.entity_name}: ${explain(main, mainSnapshot, label)}`,
    todo: rule.todo,
    figures: own ? figuresOf(snapshots.get(own.id)!) : null,
    target: { level: main.level, name: main.entity_name, figures: figuresOf(mainSnapshot) },
    ids: rows.map((r) => r.id),
    children,
    actions,
    range: dated ? { dateFrom: dated.dateFrom!, dateTo: dated.dateTo! } : null,
    note: main.note,
    resolvedAt: main.resolved_at,
  };
}
