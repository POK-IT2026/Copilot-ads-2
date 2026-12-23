"use client";

import Link from "next/link";
import { useState } from "react";
import type { AlertEvidence as Evidence, PartKind, PartRow } from "@/lib/alertEvidence";
import type { AlertFigures, AlertGroup, AlertStatus } from "@/lib/alerts";
import { fmtCount, fmtMoney, fmtPct, fmtPesos } from "@/lib/format";
import { fmtDay, parseDbTime, todayMx } from "@/lib/period";
import { PLATFORM_INFO } from "@/lib/platforms";
import type { ActionKey } from "@/lib/recommendationActionRules";
import AlertTrend from "./AlertTrend";
import FitList from "./FitList";

const PART: Record<PartKind, { one: string; many: string; title: string; all: string }> = {
  keyword: { one: "palabra clave", many: "palabras clave", title: "Palabra clave", all: "/google-ads/keywords" },
  ad: { one: "anuncio", many: "anuncios", title: "Anuncio", all: "/meta-ads/ads" },
  group: { one: "grupo", many: "grupos", title: "Grupo", all: "/google-ads/ad-groups" },
};
const times = (v: number) => v.toLocaleString("es-MX", { maximumFractionDigits: 1 });
const share = (part: number, total: number) => (total > 0 ? fmtPct((part / total) * 100, 0) : fmtPct(0, 0));

/** Las cuatro cifras de la campaña, cada una contra toda su plataforma. */
export function AlertFacts({ own, total, platform }: { own: AlertFigures; total: AlertFigures | null; platform: string }) {
  const ratio = own.cpl !== null && total?.cpl ? own.cpl / total.cpl : null;
  const cost =
    ratio === null
      ? ""
      : Math.abs(ratio - 1) < 0.05
        ? "Igual al promedio"
        : ratio >= 1.95
          ? `${times(ratio)} veces el promedio`
          : `${fmtPct(Math.abs(ratio - 1) * 100, 0)} ${ratio > 1 ? "arriba" : "abajo"} del promedio`;
  const facts: Array<[string, string, string, string]> = [
    ["Costo c/u", own.cpl === null ? "Sin contactos" : fmtMoney(own.cpl), cost, ratio === null ? "" : ratio > 1.5 ? "bad" : ratio < 0.95 ? "good" : ""],
    ["Contactos", fmtCount(own.contacts), total ? `${share(own.contacts, total.contacts)} del total de ${platform}` : "", ""],
    ["Gasto", fmtPesos(own.spend), total ? `${share(own.spend, total.spend)} del total de ${platform}` : "", ""],
    ["CTR", fmtPct(own.ctr, 2), total ? `Promedio ${fmtPct(total.ctr, 2)}` : "", ""],
  ];
  return (
    <div className="ms-facts c4 ms-num">
      {facts.map(([label, value, note, tone]) => (
        <div key={label}>
          <span>{label}</span>
          <b>{value}</b>
          {note && (
            <small className={tone} title={note}>
              {note}
            </small>
          )}
        </div>
      ))}
    </div>
  );
}

/** Lo que dicen las cifras sobre por dónde empezar: se suma al consejo de la regla. */
export function hint(alert: AlertGroup, { parts }: Evidence): string {
  if (alert.kind !== "bad") return "";
  const { many, one } = PART[parts.kind];
  const she = parts.kind === "keyword";
  const wasted = parts.rows.filter((p) => p.wasted);
  if (wasted.length > 0) {
    const spend = fmtPesos(wasted.reduce((a, p) => a + p.spend, 0));
    return wasted.length === 1
      ? ` ${she ? "Una" : "Un"} ${one} se llevó ${spend} sin un solo contacto: empieza por ${she ? "esa" : "ese"}.`
      : ` ${wasted.length}\u00a0${many} se llevaron ${spend} sin un solo contacto: empieza por ${she ? "esas" : "esos"}.`;
  }
  const priced = parts.rows.filter((p) => p.cpl !== null).sort((a, b) => a.cpl! - b.cpl!);
  const [best, worst] = [priced[0], priced[priced.length - 1]];
  if (!best || worst.cpl! < best.cpl! * 1.5) return "";
  return ` «${best.name}» trae contactos a ${fmtPesos(best.cpl)}; «${worst.name}», a ${fmtPesos(worst.cpl)}.`;
}

export default function AlertEvidence({ alert, evidence, tab }: { alert: AlertGroup; evidence: Evidence; tab: AlertStatus }) {
  const platform = PLATFORM_INFO[alert.platform].short;
  const actions = tab === "pending" ? alert.actions.map((a) => a.action) : [];
  // Si el problema es de un conjunto o anuncio, la acción lo toca a él y no a toda la campaña.
  const figures = alert.target?.level === "campaign" ? evidence.own : (alert.target?.figures ?? null);
  const last =
    actions.length > 0 && figures ? (
      <Effect actions={actions} figures={figures} evidence={evidence} scope={alert.target?.level === "campaign" ? null : alert.target!.name} />
    ) : evidence.changes.length > 0 ? (
      <Changes rows={evidence.changes} />
    ) : null;
  return (
    <div className={`ms-ev ${last ? "" : "tres"}`}>
      <AlertTrend weeks={evidence.weeks} average={evidence.total.cpl} platform={platform} kind={alert.kind} />
      <Compare alert={alert} evidence={evidence} platform={platform} />
      <Parts alert={alert} parts={evidence.parts} />
      {last}
    </div>
  );
}

function Compare({ alert, evidence, platform }: { alert: AlertGroup; evidence: Evidence; platform: string }) {
  const { peers, total } = evidence;
  const max = Math.max(...peers.map((p) => p.cpl ?? 0), total.cpl ?? 0, 1);
  return (
    <div className="ms-bl">
      <div className="ms-bl-h">
        <b>Contra las demás de {platform}</b>
        <span className="x">Raya = promedio</span>
      </div>
      <FitList className="ms-cmp ms-num" keep={peers.findIndex((p) => p.id === alert.campaignId)}>
        {peers.map((p) => (
          <div key={p.id} className={p.id === alert.campaignId ? `on ${alert.kind}` : ""} title={`${p.name}: ${p.cpl === null ? "sin contactos" : fmtMoney(p.cpl)}`}>
            <span>{p.name}</span>
            <u style={{ "--m": `${((total.cpl ?? 0) / max) * 100}%` } as React.CSSProperties}>
              <i style={{ width: `${((p.cpl ?? 0) / max) * 100}%` }} />
            </u>
            <em>{p.cpl === null ? "Ninguno" : fmtPesos(p.cpl)}</em>
          </div>
        ))}
      </FitList>
    </div>
  );
}

function Parts({ alert, parts }: { alert: AlertGroup; parts: Evidence["parts"] }) {
  const { title, many, all } = PART[parts.kind];
  // Un anuncio puede tener además su propio aviso, distinto al de la campaña.
  const tag = (p: PartRow) => alert.children.find((c) => c.entityId === p.id && c.tag !== alert.tag)?.tag;
  return (
    <div className="ms-bl">
      <div className="ms-bl-h">
        <b>Dónde se va el gasto</b>
        {parts.rows.length > 0 && (
          <Link className="ms-link x" href={all}>
            Ver {many}
          </Link>
        )}
      </div>
      {parts.rows.length === 0 ? (
        <p className="ms-bl-no">{PLATFORM_INFO[alert.platform].name} no reparte el gasto de esta campaña por palabra clave ni por grupo.</p>
      ) : (
        <FitList className="ms-parts ms-num">
          <div>
            <span>{title}</span>
            <span>Gasto</span>
            <span>Contactos</span>
            <span>Costo c/u</span>
          </div>
          {parts.rows.map((p) => (
            <div key={p.id} className={p.wasted ? "z" : ""}>
              <span title={p.name}>
                {p.name}
                {tag(p) && <small> · {tag(p)}</small>}
              </span>
              <span>{fmtPesos(p.spend)}</span>
              <span>{fmtCount(p.contacts)}</span>
              <b>{p.cpl === null ? "—" : fmtPesos(p.cpl)}</b>
            </div>
          ))}
        </FitList>
      )}
    </div>
  );
}

const FACTOR: Record<ActionKey, number> = { budget_down: 0.8, budget_up: 1.2, pause: 0 };
const EFFECT: Record<ActionKey, string> = { budget_down: "Bajar 20\u00a0%", budget_up: "Subir 20\u00a0%", pause: "Pausar" };

/** Qué pasaría con cada acción si el costo por contacto se mantiene. */
function Effect({ actions, figures, evidence, scope }: { actions: ActionKey[]; figures: AlertFigures; evidence: Evidence; scope: string | null }) {
  const [action, setAction] = useState(actions[0]);
  const { better, days } = evidence;
  const factor = FACTOR[action];
  const spend = figures.spend * (factor - 1);
  const contacts = Math.round(figures.contacts * factor) - Math.round(figures.contacts);
  const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");
  return (
    <div className="ms-bl">
      <div className="ms-bl-h">
        <b title={scope ?? undefined}>{scope ? `Si cambias «${scope}»` : "Si la cambias"}</b>
        {actions.length > 1 ? (
          <div className="ms-mini" role="group" aria-label="Qué cambio probar">
            {actions.map((a) => (
              <button key={a} type="button" className={a === action ? "on" : ""} aria-pressed={a === action} onClick={() => setAction(a)}>
                {EFFECT[a]}
              </button>
            ))}
          </div>
        ) : (
          <span className="x">{EFFECT[action]}</span>
        )}
      </div>
      <div className="ms-effect ms-num">
        <div>
          <span>Gasto, {days} {days === 1 ? "día" : "días"}</span>
          <b>
            <s>{fmtPesos(figures.spend)} →</s> {fmtPesos(figures.spend * factor)}
          </b>
          <em>
            {sign(spend)}
            {fmtPesos(Math.abs(spend))}
          </em>
        </div>
        <div>
          <span>Contactos</span>
          <b>
            <s>{fmtCount(Math.round(figures.contacts))} →</s> {fmtCount(Math.round(figures.contacts * factor))}
          </b>
          <em>
            {sign(contacts)}
            {fmtCount(Math.abs(contacts))}
          </em>
        </div>
        <p>
          {spend > 0 ? (
            figures.cpl === null ? (
              "Todavía no trae contactos: no se puede estimar cuántos más traería."
            ) : (
              <>
                Cada contacto extra saldría en <b>{fmtMoney(figures.cpl)}</b>, si el costo se mantiene.
              </>
            )
          ) : better && -spend > better.spend / 2 ? (
            // Meterle de golpe mucho más de lo que hoy gasta no da los mismos contactos: no se promete una cifra.
            <>
              Hoy el contacto más barato está en <b>{better.name}</b>, a {fmtPesos(better.cpl)}. Pásale ese dinero poco a poco.
            </>
          ) : better ? (
            <>
              Esos {fmtPesos(-spend)} traerían unos <b>{fmtCount(Math.round(-spend / better.cpl!))} contactos</b> en <b>{better.name}</b>, a {fmtPesos(better.cpl)} cada uno.
            </>
          ) : (
            "Ninguna otra campaña activa trae contactos más baratos."
          )}
        </p>
      </div>
    </div>
  );
}

function Changes({ rows }: { rows: Evidence["changes"] }) {
  return (
    <div className="ms-bl">
      <div className="ms-bl-h">
        <b>Lo que ya se cambió</b>
        <span className="x">Desde la suite</span>
      </div>
      <FitList className="ms-log ms-num">
        {rows.map((c) => (
          <div key={`${c.at}${c.text}`}>
            <span>{fmtDay(todayMx(parseDbTime(c.at) ?? new Date()))}</span>
            <p title={c.text}>{c.text}</p>
          </div>
        ))}
      </FitList>
    </div>
  );
}
