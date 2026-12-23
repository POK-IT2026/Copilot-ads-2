"use client";

import { useEffect, useRef, useState } from "react";
import { addDays } from "@/lib/dateRanges";
import { fmtAxis } from "@/lib/format";
import { fmtMetric, METRICS, totals, type MetricKey, type Totals } from "@/lib/metrics";
import type { DayRow, PlatformSeries } from "@/lib/overview";
import { fmtDay, fmtRange } from "@/lib/period";
import { PLATFORM_INFO } from "@/lib/platforms";

const LEFT = 58;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 24;
/** Con más días que esto se junta por semana: las barras quedaban de 2 px. */
export const WEEKLY_FROM = 46;

interface Point {
  from: string;
  to: string;
  total: Totals;
  parts: Totals[];
}

function group(series: DayRow[][], step: number): Point[] {
  const days = series[0]?.length ?? 0;
  return Array.from({ length: Math.ceil(days / step) }, (_, i) => {
    const parts = series.map((rows) => rows.slice(i * step, i * step + step));
    const from = parts[0][0].date;
    return { from, to: addDays(from, parts[0].length - 1), total: totals(parts.flat()), parts: parts.map(totals) };
  });
}

function ticks(max: number): number[] {
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10].map((x) => x * pow).find((s) => max / s <= 5)!;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

/**
 * Una sola gráfica para los cuatro indicadores. Se dibuja en pixeles reales
 * (sin estirar el SVG) para que textos y líneas no se deformen.
 */
export default function MetricChart({ metric, series }: { metric: MetricKey; series: PlatformSeries[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current!;
    const measure = () => setSize({ w: el.clientWidth - 24, h: el.clientHeight - 10 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const info = METRICS[metric];
  const active = series.filter((s) => s.connected);
  const days = active[0]?.current.length ?? 0;
  const step = days >= WEEKLY_FROM ? 7 : 1;
  const current = group(active.map((s) => s.current), step);
  const hasPrevious = active.length > 0 && active.every((s) => s.previous);
  const previous = hasPrevious ? group(active.map((s) => s.previous!), step) : [];
  const draw = size && size.w > 120 && size.h > 90 && current.length > 0;

  let content = null;
  if (draw) {
    const { w, h } = size;
    const max = Math.max(1, ...[...current, ...previous].map((p) => p.total[metric] ?? 0));
    const scale = ticks(max);
    const top = scale[scale.length - 1];
    const iw = w - LEFT - RIGHT;
    const ih = h - TOP - BOTTOM;
    const slot = iw / current.length;
    const x = (i: number) => LEFT + slot * (i + 0.5);
    const y = (v: number) => TOP + ih * (1 - v / top);
    const every = Math.max(1, Math.ceil(current.length / Math.floor(iw / 74)));
    const bar = Math.min(slot * 0.66, 26);
    const line = (points: Point[]) => {
      let d = "";
      let pen = false;
      points.forEach((p, i) => {
        const v = p.total[metric];
        if (v === null) pen = false;
        else {
          d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
          pen = true;
        }
      });
      return d;
    };
    const at = hover === null ? null : current[hover];
    const before = hover === null ? null : previous[hover];

    content = (
      <>
        <svg
          width={w}
          height={h}
          role="img"
          aria-label={`${info.label} por ${step > 1 ? "semana" : "día"}`}
          onPointerMove={(e) => {
            const i = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / slot);
            setHover(i >= 0 && i < current.length ? i : null);
          }}
          onPointerLeave={() => setHover(null)}
        >
          {scale.map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={w - RIGHT} y1={y(t)} y2={y(t)} stroke={t ? "#E9ECF4" : "#CDD2E1"} />
              <text x={LEFT - 9} y={y(t) + 4} textAnchor="end">
                {fmtAxis(t, info.money)}
              </text>
            </g>
          ))}
          {current.map((p, i) =>
            i % every === 0 ? (
              <text key={p.from} x={x(i)} y={h - 5} textAnchor="middle">
                {fmtDay(p.from)}
              </text>
            ) : null
          )}
          {info.additive &&
            current.map((p, i) => {
              let base = y(0);
              return p.parts.map((part, j) => {
                const height = (ih * (part[metric] ?? 0)) / top;
                if (height < 0.4) return null;
                base -= height;
                return (
                  <rect
                    key={`${i}-${j}`}
                    x={x(i) - bar / 2}
                    y={base}
                    width={bar}
                    height={height}
                    fill={PLATFORM_INFO[active[j].platform].color}
                    opacity={hover === null || hover === i ? 1 : 0.55}
                  />
                );
              });
            })}
          {hasPrevious && (
            <path d={line(previous)} fill="none" stroke="#A9AEC4" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
          )}
          {!info.additive && (
            <path d={line(current)} fill="none" stroke="#354EEC" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          )}
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={TOP} y2={TOP + ih} stroke="#0F1424" strokeOpacity="0.25" />
          )}
          <rect x={LEFT} y={TOP} width={iw} height={ih} fill="transparent" />
        </svg>
        {at && (
          <div
            className="ms-tip ms-num"
            style={{
              top: 14,
              ...(x(hover!) > w * 0.6 ? { right: w - x(hover!) + 24 } : { left: x(hover!) + 24 }),
            }}
          >
            <b>{fmtRange(at.from, at.to)}</b>
            <div>
              <span>{info.label}</span>
              <b>{fmtMetric(metric, at.total[metric])}</b>
            </div>
            {info.additive &&
              active.length > 1 &&
              active.map((s, j) => (
                <div key={s.platform}>
                  <span>{PLATFORM_INFO[s.platform].name}</span>
                  {metric === "contacts" && !s.measured ? "Sin medir" : fmtMetric(metric, at.parts[j][metric])}
                </div>
              ))}
            {before && (
              <div>
                <span>Antes, {fmtRange(before.from, before.to)}</span>
                {fmtMetric(metric, before.total[metric])}
              </div>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="ms-chart" ref={box}>
      {content}
    </div>
  );
}
