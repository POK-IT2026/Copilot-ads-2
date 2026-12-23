"use client";

import Link from "next/link";
import { useState } from "react";
import type { AlertGroup } from "@/lib/alerts";
import type { EntityRow } from "@/lib/entities";
import { fmtCount, fmtInt, fmtMoney, fmtPct, fmtPesos } from "@/lib/format";
import { fmtMetric, METRICS, totals, type ChangeNote, type MetricKey } from "@/lib/metrics";
import type { PlatformSeries } from "@/lib/overview";
import { fmtRange, type Period } from "@/lib/period";
import { PLATFORM_INFO } from "@/lib/platforms";
import Attention from "./Attention";
import Delta from "./Delta";
import EntityDrawer from "./EntityDrawer";
import FitList from "./FitList";
import MetricChart, { WEEKLY_FROM } from "./MetricChart";
import PlatformChip from "./PlatformChip";

const KEYS: MetricKey[] = ["contacts", "cpl", "spend", "cpc"];

interface Props {
  series: PlatformSeries[];
  period: Period;
  /** Hay datos del periodo contra el que se compara. */
  comparable: boolean;
  alerts: AlertGroup[];
  alertTotal: number;
  /** Solo en el resumen de una plataforma. */
  campaigns?: EntityRow[];
  notes?: ChangeNote[];
}

/** Resumen (opción B): los cuatro indicadores mandan en una sola gráfica. */
export default function Overview({ series: all, period, comparable, alerts, alertTotal, campaigns, notes = [] }: Props) {
  const series = comparable ? all : all.map((s) => ({ ...s, previous: null }));
  const connected = series.filter((s) => s.connected);
  // Sin conversiones que medir, la gráfica abre en lo que sí hay.
  const [metric, setMetric] = useState<MetricKey>(() => (connected.some((s) => s.measured) ? "contacts" : "spend"));
  const single = campaigns ? series[0] : null;
  const days = connected[0]?.current.length ?? 0;

  if (connected.length === 0) {
    return (
      <div className="ms-card ms-empty">
        <b>{single ? `${PLATFORM_INFO[single.platform].name} no está conectado` : "Todavía no hay plataformas conectadas"}</b>
        <p>Faltan sus credenciales en el servidor. Pídelas a TI; al conectarla, los datos entran solos en la siguiente sincronización.</p>
      </div>
    );
  }

  return (
    <>
      <Kpis series={connected} days={days} metric={metric} onMetric={setMetric} />
      {!single && (
        <div className="ms-row c3">
          {series.map((s) => (
            <PlatformCard key={s.platform} series={s} totalSpend={totals(connected.flatMap((c) => c.current)).spend} />
          ))}
        </div>
      )}
      <div className="ms-row fill cg">
        <section className="ms-card ms-col">
          <div className="ms-ct">
            <h2>
              {METRICS[metric].label} por {days >= WEEKLY_FROM ? "semana" : "día"}
            </h2>
            <div className="ms-ct-x">
              {METRICS[metric].additive ? (
                connected.map((s) => (
                  <span className="ms-key" key={s.platform}>
                    <i style={{ background: PLATFORM_INFO[s.platform].color }} />
                    {PLATFORM_INFO[s.platform].short}
                  </span>
                ))
              ) : (
                <span className="ms-key">
                  <i style={{ background: "var(--ms-az)" }} />
                  Este periodo
                </span>
              )}
              {comparable && (
                <span className="ms-key">
                  <i className="ln" />
                  Antes
                </span>
              )}
            </div>
          </div>
          <MetricChart metric={metric} series={connected} />
        </section>
        {!single ? (
          <Attention alerts={alerts} total={alertTotal} />
        ) : single.platform === "chatgpt" ? (
          <div className="ms-stack">
            <TopCampaigns rows={campaigns!} platform="chatgpt" />
            <Changes notes={notes} period={period} />
            <Reach series={single} />
            <section className="ms-card ms-col">
              <div className="ms-ct">
                <h2>Cómo leer estos números</h2>
              </div>
              <p className="ms-note" style={{ paddingTop: 2 }}>
                ChatGPT Ads cierra el gasto con horas de retraso: el de hoy y ayer puede salir en 0 o cambiar.
                {single.measured
                  ? ""
                  : " Todavía no comparte cuántos contactos trae cada campaña, así que aquí no hay costo por contacto. En el Resumen general su gasto sí se suma y sube el costo por contacto de todos."}
              </p>
            </section>
          </div>
        ) : (
          <TopCampaigns rows={campaigns!} platform={single.platform} />
        )}
      </div>
      {single && single.platform !== "chatgpt" && (
        <div className="ms-row c2" style={{ flex: "none" }}>
          <Changes notes={notes} period={period} />
          <Attention alerts={alerts} total={alertTotal} scope={single.platform} />
        </div>
      )}
    </>
  );
}

function Kpis({
  series,
  days,
  metric,
  onMetric,
}: {
  series: PlatformSeries[];
  days: number;
  metric: MetricKey;
  onMetric: (m: MetricKey) => void;
}) {
  const now = totals(series.flatMap((s) => s.current));
  const before = series.every((s) => s.previous) ? totals(series.flatMap((s) => s.previous!)) : null;
  const by = (p: string) => series.find((s) => s.platform === p);
  const meta = by("meta") && totals(by("meta")!.current);
  const google = by("google") && totals(by("google")!.current);
  const blind = series.find((s) => !s.measured && s.current.some((d) => d.spend > 0));
  const unmeasured = series.every((s) => !s.measured);

  const sub: Record<MetricKey, string> = {
    contacts: unmeasured
      ? "Sus conversiones todavía no se miden"
      : [
          meta && `${fmtInt(meta.leads)} leads · ${fmtInt(meta.messages)} mensajes`,
          google && `${fmtCount(google.contacts)} ${meta ? "de Google" : "conversiones"}`,
        ]
          .filter(Boolean)
          .join(" · "),
    cpl: blind && !unmeasured ? `Incluye el gasto de ${PLATFORM_INFO[blind.platform].short}, sin medir` : "Lo que cuesta cada lead o mensaje",
    spend: `${fmtPesos(now.spend / Math.max(1, days))} al día en promedio`,
    cpc: `${fmtInt(now.clicks)} clics${now.ctr === null ? "" : ` · CTR ${fmtPct(now.ctr, 2)}`}`,
  };

  return (
    <div className="ms-kpis">
      {KEYS.map((k) => {
        const none = unmeasured && (k === "contacts" || k === "cpl");
        const previous = before?.[k] ?? null;
        return (
          <button key={k} type="button" className={`ms-card ms-kpi ${metric === k ? "on" : ""}`} aria-pressed={metric === k} disabled={none} onClick={() => onMetric(k)}>
            <span className="ms-kpi-l">
              {METRICS[k].label}
              {!none && <u>{metric === k ? "En la gráfica" : "Ver en la gráfica"}</u>}
            </span>
            <span className="ms-kpi-v ms-num">
              <b title={k === "spend" ? fmtMoney(now.spend) : undefined}>{none ? "Sin medir" : fmtMetric(k, now[k])}</b>
              {before && !none && (
                <span>
                  <Delta current={now[k]} previous={previous} better={METRICS[k].better} />
                  <small>{previous ? `antes ${fmtMetric(k, previous)}` : "antes sin datos"}</small>
                </span>
              )}
            </span>
            <span className="ms-kpi-s ms-num" title={sub[k]}>
              {sub[k]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function PlatformCard({ series, totalSpend }: { series: PlatformSeries; totalSpend: number }) {
  const info = PLATFORM_INFO[series.platform];
  const now = totals(series.current);
  const before = series.previous ? totals(series.previous) : null;
  if (!series.connected) {
    return (
      <section className="ms-card ms-plat">
        <div className="ms-plat-h">
          <PlatformChip platform={series.platform} />
          <b>{info.name}</b>
          <span>Sin conectar</span>
        </div>
        <p className="ms-mut">Falta su llave en el servidor. En cuanto TI la configure, sus datos entran solos.</p>
      </section>
    );
  }
  return (
    <section className="ms-card ms-plat">
      <div className="ms-plat-h">
        <PlatformChip platform={series.platform} />
        <b>{info.name}</b>
        <span className="ms-num">{totalSpend > 0 ? `${fmtPct((now.spend / totalSpend) * 100, 0)} del gasto` : ""}</span>
      </div>
      <div className="ms-plat-n ms-num">
        <div>
          <span>Contactos</span>
          <b>{series.measured ? fmtCount(now.contacts) : "Sin medir"}</b>
          {before && series.measured && <Delta current={now.contacts} previous={before.contacts} better="up" />}
        </div>
        <div>
          <span>Gasto</span>
          <b title={fmtMoney(now.spend)}>{fmtPesos(now.spend)}</b>
          {before && <Delta current={now.spend} previous={before.spend} better={null} />}
        </div>
        <div>
          <span>Costo c/u</span>
          <b>{!series.measured ? "Sin medir" : now.cpl === null ? "Sin dato" : fmtMoney(now.cpl)}</b>
          {before && series.measured && <Delta current={now.cpl} previous={before.cpl} better="down" />}
        </div>
      </div>
      <div className="ms-plat-f">
        <span>Gasto por día</span>
        <Spark series={series} />
        <Link className="ms-link" href={info.home}>
          Ver {info.name}
        </Link>
      </div>
    </section>
  );
}

function Spark({ series }: { series: PlatformSeries }) {
  const values = series.current.map((d) => d.spend);
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => `${((i * 300) / Math.max(1, values.length - 1)).toFixed(1)} ${(34 - (v / max) * 30).toFixed(1)}`);
  const color = PLATFORM_INFO[series.platform].color;
  return (
    <svg className="ms-spark" viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden>
      <path d={`M0 36L${points.join("L")}L300 36Z`} fill={color} opacity="0.16" />
      <path d={`M${points.join("L")}`} fill="none" stroke={series.platform === "google" ? "#D9A800" : color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function TopCampaigns({ rows, platform }: { rows: EntityRow[]; platform: PlatformSeries["platform"] }) {
  const [open, setOpen] = useState<EntityRow | null>(null);
  const top = [...rows].sort((a, b) => b.spend - a.spend).slice(0, 7);
  return (
    <section className="ms-card ms-col">
      <div className="ms-ct">
        <h2>Campañas con más gasto</h2>
        {platform !== "chatgpt" && (
          <div className="ms-ct-x">
            <Link className="ms-link" href={`${PLATFORM_INFO[platform].home}/campaigns`}>
              Ver todas
            </Link>
          </div>
        )}
      </div>
      {top.length === 0 ? (
        <p className="ms-note ms-mut">Sin campañas con gasto en este periodo.</p>
      ) : (
        <FitList>
          {top.map((r) => (
            <button type="button" className="ms-li ms-li-btn" key={r.id} onClick={() => setOpen(r)}>
              <span className="ms-li-t">
                <b title={r.name}>{r.name}</b>
                <small className="ms-mut">{platform === "chatgpt" ? `${fmtInt(r.clicks)} clics` : r.context}</small>
              </span>
              <span className="ms-li-n ms-num">
                <b>{fmtPesos(r.spend)}</b>
                <small className="ms-mut">
                  {platform === "chatgpt" ? `CTR ${fmtPct(r.ctr, 2)}` : `${fmtCount(r.contacts)} contactos`}
                </small>
              </span>
              <span className="ms-li-n ms-num">
                <b>{platform === "chatgpt" ? (r.cpc === null ? "Sin clics" : fmtMoney(r.cpc)) : r.cpl === null ? "Sin contactos" : fmtMoney(r.cpl)}</b>
                {platform === "chatgpt" ? <small className="ms-mut">por clic</small> : <Delta current={r.cpl} previous={r.previousCpl} better="down" />}
              </span>
            </button>
          ))}
        </FitList>
      )}
      {open && <EntityDrawer row={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Lo que sí mide una plataforma que todavía no reporta contactos. */
function Reach({ series }: { series: PlatformSeries }) {
  const t = totals(series.current);
  const facts = [
    ["Impresiones", fmtInt(t.impressions)],
    ["Clics", fmtInt(t.clicks)],
    ["CTR", t.ctr === null ? "Sin dato" : fmtPct(t.ctr, 2)],
    ["Mil impresiones", t.impressions > 0 ? fmtMoney((t.spend / t.impressions) * 1000) : "Sin dato"],
  ];
  return (
    <section className="ms-card ms-col ms-reach" style={{ padding: "0 14px 14px" }}>
      <div className="ms-ct" style={{ paddingInline: 0 }}>
        <h2>Cuánta gente lo vio</h2>
      </div>
      <div className="ms-facts c4 ms-num">
        {facts.map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
    </section>
  );
}

function Changes({ notes, period }: { notes: ChangeNote[]; period: Period }) {
  return (
    <section className="ms-card ms-col">
      <div className="ms-ct">
        <h2>Qué cambió</h2>
        <p>{period.compare ? `contra ${fmtRange(period.compare.dateFrom, period.compare.dateTo)}` : ""}</p>
      </div>
      {notes.length === 0 ? (
        <p className="ms-note ms-mut">
          {period.compare ? "Sin cambios que mostrar en este periodo." : "Elige en «Contra» con qué comparar para ver qué cambió."}
        </p>
      ) : (
        <div className="ms-list">
          {notes.map((n) => (
            <div className="ms-li" key={n.title}>
              <PlatformChip platform={n.platform} />
              <div className="ms-li-t">
                <b title={n.title}>{n.title}</b>
                <p>{n.detail}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
