"use client";

import { useDeferredValue, useState, type ReactNode } from "react";
import type { EntityRow } from "@/lib/entities";
import { fmtCount, fmtInt, fmtMoney, fmtPct, fmtPesos } from "@/lib/format";
import Delta from "./Delta";
import EntityDrawer from "./EntityDrawer";
import FilterBar from "./FilterBar";
import Icon from "./Icon";
import Pager from "./Pager";
import Popover, { Options } from "./Popover";
import { usePages } from "./usePages";
import type { Period } from "@/lib/period";

export type SortKey = "name" | "spend" | "contacts" | "cpl" | "ctr" | "impressions";
export interface Sort {
  key: SortKey;
  desc: boolean;
}

const WIDTHS = ["33%", "13%", "14%", "15%", "11%", "14%"];
const ROW = 50;
/** Encabezado (52), total (44) y páginas (46). */
const RESERVE = 142;

const pathOf = (r: EntityRow) => (r.level === "campaign" ? r.name : `${r.context} › ${r.name}`);
const clean = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Tabla única de la suite: seis columnas con el dato secundario debajo. Cabe
 * siempre a lo ancho (antes eran diez columnas con barra horizontal) y lo que
 * no cabe a lo alto va en páginas.
 */
export default function EntityTable({
  rows,
  parts = {},
  singular,
  contextLabel,
  average,
  accountId,
  accounts,
  period,
  tabs,
  initialSort = { key: "spend", desc: true },
  rank = false,
  hasStatus = true,
  emptyText = "Sin datos en este periodo. Prueba con otro periodo o actualiza la sincronización.",
}: {
  rows: EntityRow[];
  /** Lo que cuelga de cada renglón, por su ruta (campaña › conjunto). */
  parts?: Record<string, EntityRow[]>;
  singular: string;
  contextLabel: string;
  /** Costo por contacto promedio de la cuenta: marca lo que cuesta más del doble. */
  average: number | null;
  accountId: string;
  accounts: string[];
  period: Period;
  tabs?: ReactNode;
  initialSort?: Sort;
  rank?: boolean;
  hasStatus?: boolean;
  emptyText?: string;
}) {
  const [sort, setSort] = useState<Sort>(initialSort);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "on" | "off">("all");
  const [open, setOpen] = useState<EntityRow | null>(null);
  const words = clean(useDeferredValue(query)).split(/\s+/).filter(Boolean);
  const spendTotal = rows.reduce((a, r) => a + r.spend, 0);

  const visible = rows
    .filter((r) => status === "all" || r.active === (status === "on"))
    .filter((r) => {
      const text = clean(`${r.name} ${r.context}`);
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => {
      if (sort.key === "name") return a.name.localeCompare(b.name, "es") * (sort.desc ? -1 : 1);
      const x = a[sort.key];
      const y = b[sort.key];
      // Sin contactos no hay costo: siempre al final.
      if (x === null || y === null) return Number(x === null) - Number(y === null) || b.spend - a.spend;
      return (x - y) * (sort.desc ? -1 : 1) || b.spend - a.spend;
    });
  const { box, page, pages, setPage, from, to, size, height } = usePages(visible.length, ROW, RESERVE);
  const shown = visible.slice(from, to);
  const sum = visible.reduce(
    (a, r) => ({ spend: a.spend + r.spend, contacts: a.contacts + r.contacts, clicks: a.clicks + r.clicks, impressions: a.impressions + r.impressions }),
    { spend: 0, contacts: 0, clicks: 0, impressions: 0 }
  );
  const google = rows[0]?.platform === "google";

  const columns: Array<{ key: SortKey; label: string; sub: string }> = [
    { key: "name", label: singular, sub: contextLabel },
    { key: "spend", label: "Gasto", sub: "del total" },
    { key: "contacts", label: "Contactos", sub: google ? "conversiones" : "leads · mensajes" },
    { key: "cpl", label: "Costo c/u", sub: period.compare ? "contra antes" : "por contacto" },
    { key: "ctr", label: "CTR", sub: "costo por clic" },
    { key: "impressions", label: "Impresiones", sub: "clics" },
  ];

  function sortBy(key: SortKey) {
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "name" && key !== "cpl" }));
    setPage(0);
  }

  const reset = () => {
    setQuery("");
    setStatus("all");
  };

  return (
    <>
      <FilterBar period={period} accounts={accounts} accountId={accountId} start={tabs}>
        {hasStatus && (
          <Popover
            className={`ms-f ${status === "all" ? "" : "on"}`}
            label={
              <>
                <span className="ms-hide-1">Estado</span>
                <b>{{ all: "Todos", on: "Activas", off: "Pausadas" }[status]}</b>
              </>
            }
          >
            {(close) => (
              <Options
                value={status}
                options={[
                  { key: "all", label: "Todos" },
                  { key: "on", label: "Activas" },
                  { key: "off", label: "Pausadas" },
                ]}
                onPick={(k) => {
                  setStatus(k);
                  setPage(0);
                  close();
                }}
              />
            )}
          </Popover>
        )}
        <label className="ms-search">
          <Icon name="search" size={14} />
          <input
            type="text"
            value={query}
            placeholder="Buscar"
            aria-label={`Buscar ${singular.toLowerCase()}`}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </FilterBar>

      <section className="ms-card ms-col" ref={box} style={{ overflow: "hidden" }}>
        {rows.length === 0 ? (
          <div className="ms-empty">
            <b>Nada que mostrar</b>
            <p>{emptyText}</p>
          </div>
        ) : (
          <>
            <table className="ms-table ms-num ms-t6">
              <colgroup>
                {WIDTHS.map((w, i) => (
                  <col key={i} style={{ width: w }} />
                ))}
              </colgroup>
              <thead>
                <tr className="dos">
                  {columns.map((c) => (
                    <th key={c.key} aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}>
                      <button type="button" className={sort.key === c.key ? "on" : ""} onClick={() => sortBy(c.key)}>
                        {c.label}
                        {sort.key === c.key ? (sort.desc ? " ↓" : " ↑") : ""}
                        <small>{c.sub}</small>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r, i) => (
                  <Row
                    key={r.id}
                    row={r}
                    place={rank ? from + i + 1 : null}
                    share={spendTotal > 0 ? (r.spend / spendTotal) * 100 : 0}
                    times={average && r.cpl !== null ? r.cpl / average : 0}
                    showDot={hasStatus}
                    height={height}
                    onOpen={() => setOpen(r)}
                  />
                ))}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={6} className="izq" style={{ height: 76 }}>
                      Nada coincide.{" "}
                      <button type="button" className="ms-link" onClick={reset}>
                        Quitar filtros
                      </button>
                    </td>
                  </tr>
                )}
              </tbody>
              {shown.length > 0 && (
                <tfoot>
                  <tr>
                    <td>Total</td>
                    <td>{fmtPesos(sum.spend)}</td>
                    <td>{fmtCount(sum.contacts)}</td>
                    <td>{sum.contacts > 0 ? fmtMoney(sum.spend / sum.contacts) : ""}</td>
                    <td>{sum.impressions > 0 ? fmtPct((sum.clicks / sum.impressions) * 100, 2) : ""}</td>
                    <td>{fmtInt(sum.impressions)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
            {visible.length > size && <Pager page={page} pages={pages} from={from} to={to} total={visible.length} onPage={setPage} />}
          </>
        )}
      </section>
      {open && (
        <EntityDrawer row={open} parts={parts[pathOf(open)]} accountId={accountId} onOpen={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

function Row({
  row: r,
  place,
  share,
  times,
  showDot,
  height,
  onOpen,
}: {
  row: EntityRow;
  place: number | null;
  share: number;
  times: number;
  showDot: boolean;
  height: number;
  onOpen: () => void;
}) {
  return (
    <tr className="cl" style={{ height }} onClick={onOpen}>
      <td>
        <div className="ms-name">
          {place !== null && <span className="ms-mut" style={{ width: 18, textAlign: "right" }}>{place}</span>}
          {showDot && <span className={`ms-st ${r.active ? "on" : ""}`} style={{ gap: 0 }} title={r.status ?? undefined} />}
          <div>
            <div className="v">
              <button type="button" title={r.name} className="ms-ell" style={{ maxWidth: "100%", display: "block", fontWeight: 600 }}>
                {r.name}
              </button>
            </div>
            <div className="z" title={r.context}>
              {r.level === "keyword" ? `${r.status} · ${r.context}` : r.context}
            </div>
          </div>
        </div>
      </td>
      <td>
        <div className="v" title={fmtMoney(r.spend)}>{fmtPesos(r.spend)}</div>
        <div className="z">{fmtPct(share, share < 10 && share > 0 ? 1 : 0)} del total</div>
      </td>
      <td>
        <div className="v">{fmtCount(r.contacts)}</div>
        <div className="z">
          {r.platform === "google" ? "conversiones" : `${fmtInt(r.leads)} · ${fmtInt(r.messages)}`}
        </div>
      </td>
      <td>
        <div className="v">
          {times > 2 && (
            <span className="ms-tag bad" style={{ marginRight: 7 }} title="Contra el costo promedio de la cuenta">
              {times.toLocaleString("es-MX", { maximumFractionDigits: 1 })}×
            </span>
          )}
          {r.cpl === null ? <span className="ms-mut" style={{ fontWeight: 400 }}>Sin contactos</span> : fmtMoney(r.cpl)}
        </div>
        <div className="z">
          <Delta current={r.cpl} previous={r.previousCpl} better="down" />
        </div>
      </td>
      <td>
        <div className="v">{fmtPct(r.ctr, 2)}</div>
        <div className="z">{r.cpc === null ? "sin clics" : `${fmtMoney(r.cpc)} por clic`}</div>
      </td>
      <td>
        <div className="v">{fmtInt(r.impressions)}</div>
        <div className="z">{fmtInt(r.clicks)} clics</div>
      </td>
    </tr>
  );
}
