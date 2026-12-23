"use client";

import { useEffect, useRef, useState } from "react";
import type { AlertEvidence } from "@/lib/alertEvidence";
import type { AlertKind } from "@/lib/alertRules";
import { fmtAxis, fmtCount, fmtMoney, fmtPesos } from "@/lib/format";
import { fmtDay } from "@/lib/period";

type Metric = "cpl" | "spend" | "contacts";
const METRICS: Array<{ key: Metric; label: string }> = [
  { key: "cpl", label: "Costo c/u" },
  { key: "spend", label: "Gasto" },
  { key: "contacts", label: "Contactos" },
];
const LEFT = 48;
const RIGHT = 12;
const TOP = 18;
const BOTTOM = 19;

/** Las últimas semanas de la campaña. El costo es línea, contra el promedio de su plataforma; gasto y contactos son barras. */
export default function AlertTrend({
  weeks,
  average,
  platform,
  kind,
}: {
  weeks: AlertEvidence["weeks"];
  average: number | null;
  platform: string;
  kind: AlertKind;
}) {
  const measured = weeks.some((w) => w.contacts > 0);
  const [metric, setMetric] = useState<Metric>(measured ? "cpl" : "spend");
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = box.current!;
    const measure = () => setSize({ w: el.clientWidth - 16, h: el.clientHeight - 4 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="ms-bl">
      <div className="ms-bl-h">
        <b>Cómo viene</b>
        <div className="ms-mini" role="group" aria-label="Qué ver por semana">
          {METRICS.map((m) => (
            <button key={m.key} type="button" className={metric === m.key ? "on" : ""} aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="ms-trend" ref={box}>
        {metric === "cpl" && !measured ? (
          <p className="ms-bl-no">Sin contactos en estas semanas: no hay costo por contacto que comparar.</p>
        ) : (
          size.w > 120 && size.h > 50 && weeks.length > 0 && <Chart {...{ weeks, metric, average, platform, kind, ...size }} />
        )}
      </div>
    </div>
  );
}

function Chart({
  weeks,
  metric,
  average,
  platform,
  kind,
  w,
  h,
}: {
  weeks: AlertEvidence["weeks"];
  metric: Metric;
  average: number | null;
  platform: string;
  kind: AlertKind;
  w: number;
  h: number;
}) {
  const values = weeks.map((k) => (metric === "cpl" ? (k.contacts > 0 ? k.spend / k.contacts : null) : k[metric]));
  const line = metric === "cpl" ? average : null;
  const high = Math.max(...values.map((v) => v ?? 0), line ?? 0, 1);
  const max = high * 1.12;
  const iw = w - LEFT - RIGHT;
  const ih = h - TOP - BOTTOM;
  const slot = iw / weeks.length;
  const x = (i: number) => LEFT + slot * (i + 0.5);
  const y = (v: number) => TOP + ih * (1 - v / max);
  const text = (v: number) => (metric === "contacts" ? fmtCount(v) : fmtPesos(v));
  const color = kind === "bad" ? "#cf1b1b" : "#354eec";
  const every = Math.ceil(52 / slot);
  const bar = Math.min(slot * 0.56, 34);

  // Una semana sin contactos no tiene costo: la línea se corta ahí.
  const points = values.flatMap((v, i) => (v === null ? [] : [{ i, v, x: x(i), y: y(v) }]));
  const path = points.map((p, n) => `${n > 0 && points[n - 1].i === p.i - 1 ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");

  // El nombre del promedio va donde menos estorba: arriba o abajo de la raya, a la izquierda o a la derecha.
  const label = `Promedio de ${platform} ${fmtPesos(line)}`;
  const wide = label.length * 6.6;
  const spot = [true, false]
    .flatMap((right) => [false, true].map((above) => ({ right, above, y: y(line ?? 0) + (above ? -6 : 13) })))
    .filter((c) => c.above || c.y + 2 < TOP + ih)
    .map((c) => {
      const [from, to] = c.right ? [w - RIGHT - 2 - wide, w - RIGHT - 2] : [LEFT + 4, LEFT + 4 + wide];
      const near = points.flatMap((p, n) => {
        const q = points[n + 1];
        const steps = q ? [0, 0.25, 0.5, 0.75].map((t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t })) : [p];
        return steps.filter((k) => k.x > from - 14 && k.x < to + 14).map((k) => Math.abs(k.y - (c.y - 4)));
      });
      return { ...c, room: Math.min(60, ...near) };
    })
    .sort((a, b) => b.room - a.room)[0];

  return (
    <svg width={w} height={h} role="img" aria-label={`${METRICS.find((m) => m.key === metric)!.label} por semana`}>
      {[0, 0.5, 1].map((t) => (
        <g key={t}>
          <line x1={LEFT} x2={w - RIGHT} y1={y(high * t)} y2={y(high * t)} stroke={t ? "#e9ecf4" : "#cdd2e1"} />
          <text x={LEFT - 7} y={y(high * t) + 4} textAnchor="end">
            {fmtAxis(Math.round(high * t), metric !== "contacts")}
          </text>
        </g>
      ))}
      {weeks.map((k, i) =>
        (weeks.length - 1 - i) % every === 0 ? (
          <text key={k.from} x={x(i)} y={h - 4} textAnchor="middle">
            {fmtDay(k.from)}
          </text>
        ) : null
      )}
      {line !== null && (
        <>
          <line x1={LEFT} x2={w - RIGHT} y1={y(line)} y2={y(line)} stroke="#8d92a8" strokeWidth="1.6" strokeDasharray="5 4" />
          <text x={spot.right ? w - RIGHT - 2 : LEFT + 4} y={spot.y} textAnchor={spot.right ? "end" : "start"}>
            {label}
          </text>
        </>
      )}
      {metric === "cpl" ? (
        <>
          <path d={path} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, n) => {
            const edge = n === 0 || n === points.length - 1;
            // La etiqueta va del lado contrario al que sale la línea, para que no la cruce.
            const next = points[n === 0 ? 1 : n - 1];
            const below = next !== undefined && next.y < p.y - 14 && p.y + 16 < TOP + ih;
            return (
              <g key={p.i}>
                <circle cx={p.x} cy={p.y} r={edge ? 3.6 : 2.6} fill={color}>
                  <title>{`Semana del ${fmtDay(weeks[p.i].from)}: ${fmtMoney(p.v)} por contacto`}</title>
                </circle>
                {edge && (
                  <text x={p.x} y={below ? p.y + 16 : p.y - 8} textAnchor="middle" style={{ fontWeight: 600, fill: color }}>
                    {fmtPesos(p.v)}
                  </text>
                )}
              </g>
            );
          })}
        </>
      ) : (
        weeks.map((k, i) => {
          const v = values[i] ?? 0;
          return (
            <g key={k.from}>
              <rect x={x(i) - bar / 2} y={y(v)} width={bar} height={Math.max(0, TOP + ih - y(v))} rx="3" fill={i === weeks.length - 1 ? "#354eec" : "#c9d0f6"}>
                <title>{`Semana del ${fmtDay(k.from)}: ${text(v)}`}</title>
              </rect>
              {v > 0 && (
                <text x={x(i)} y={y(v) - 4} textAnchor="middle" style={{ fontWeight: 600 }}>
                  {slot < 50 && metric === "spend" ? `${(v / 1000).toLocaleString("es-MX", { maximumFractionDigits: 1 })}k` : text(v)}
                </text>
              )}
            </g>
          );
        })
      )}
    </svg>
  );
}
