"use client";

import { useEffect, useRef, useState } from "react";
import type { EntityRow } from "@/lib/entities";
import { fmtCount, fmtMoney, fmtPct, fmtPesos } from "@/lib/format";
import type { CreativeBucket } from "@/lib/meta/queries";
import type { Period } from "@/lib/period";
import EntityDrawer from "./EntityDrawer";
import FilterBar from "./FilterBar";
import Pager from "./Pager";

export interface Creative {
  row: EntityRow;
  bucket: CreativeBucket;
}

const TABS: Array<{ key: CreativeBucket; label: string; hint: string; empty: string }> = [
  { key: "winner", label: "Los mejores", hint: "Cuestan al menos 20 % menos que el promedio", empty: "Ningún anuncio cuesta 20 % menos que el promedio en este periodo." },
  { key: "neutral", label: "En el promedio", hint: "Cuestan parecido al promedio de la cuenta", empty: "Ningún anuncio está cerca del promedio en este periodo." },
  { key: "loser", label: "Por cambiar", hint: "Cuestan 25 % más que el promedio, o gastan sin traer contactos", empty: "Ningún anuncio está caro en este periodo." },
  { key: "no_data", label: "Con pocos datos", hint: "Menos de 100 impresiones: todavía no se puede decidir", empty: "Todos los anuncios ya tienen datos suficientes." },
];
const CARD = { width: 268, height: 142, gap: 12 };

/** Creativos de Meta comparados contra el costo promedio de la cuenta. */
export default function Creatives({ items, period, accounts, accountId }: { items: Creative[]; period: Period; accounts: string[]; accountId: string }) {
  const count = (k: CreativeBucket) => items.filter((i) => i.bucket === k).length;
  const [tab, setTab] = useState<CreativeBucket>(() => TABS.find((t) => count(t.key) > 0)?.key ?? "winner");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(12);
  const [open, setOpen] = useState<EntityRow | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const info = TABS.find((t) => t.key === tab)!;
  const list = items.filter((i) => i.bucket === tab);

  useEffect(() => {
    const el = box.current!;
    const main = el.closest<HTMLElement>(".ms-main")!;
    const measure = () => {
      const fit = (space: number, one: number) => Math.max(1, Math.floor((space + CARD.gap) / (one + CARD.gap)));
      const free = main.getBoundingClientRect().bottom - el.getBoundingClientRect().top - 72;
      setSize(fit(el.clientWidth, CARD.width) * Math.max(2, fit(free, CARD.height)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    return () => ro.disconnect();
  }, []);

  const pages = Math.max(1, Math.ceil(list.length / size));
  const at = Math.min(page, pages - 1);
  const shown = list.slice(at * size, at * size + size);

  return (
    <>
      <FilterBar
        period={period}
        accounts={accounts}
        accountId={accountId}
        note={info.hint}
        compare={false}
        start={
          <div className="ms-tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                className={tab === t.key ? "on" : ""}
                onClick={() => {
                  setTab(t.key);
                  setPage(0);
                }}
              >
                {t.label} <span className="ms-num">{count(t.key)}</span>
              </button>
            ))}
          </div>
        }
      />
      <div ref={box}>
        {shown.length === 0 ? (
          <div className="ms-card ms-empty">
            <b>{items.length === 0 ? "Sin anuncios en este periodo" : "Nada por aquí"}</b>
            <p>{items.length === 0 ? "Prueba con otro periodo o actualiza la sincronización." : info.empty}</p>
          </div>
        ) : (
          <div className="ms-crea" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${CARD.width}px, 1fr))`, gap: CARD.gap }}>
            {shown.map(({ row }) => (
              <button type="button" key={row.id} className="ms-card ms-crea-c" style={{ height: CARD.height }} onClick={() => setOpen(row)}>
                <span className="ms-crea-h">
                  {row.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={row.thumbnail} alt="" width={52} height={52} />
                  ) : (
                    <i>Sin imagen</i>
                  )}
                  <span>
                    <b title={row.name}>{row.name}</b>
                    <small title={row.context}>{row.context}</small>
                  </span>
                </span>
                <span className="ms-crea-n ms-num">
                  <span>
                    <small>Costo c/u</small>
                    <b>{row.cpl === null ? "Sin contactos" : fmtMoney(row.cpl)}</b>
                  </span>
                  <span>
                    <small>Contactos</small>
                    <b>{fmtCount(row.contacts)}</b>
                  </span>
                  <span>
                    <small>Gasto</small>
                    <b>{fmtPesos(row.spend)}</b>
                  </span>
                  <span>
                    <small>CTR</small>
                    <b>{fmtPct(row.ctr, 2)}</b>
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
        {pages > 1 && (
          <div className="ms-card" style={{ marginTop: CARD.gap }}>
            <Pager page={at} pages={pages} from={at * size} to={at * size + shown.length} total={list.length} onPage={setPage} />
          </div>
        )}
      </div>
      {open && <EntityDrawer row={open} onClose={() => setOpen(null)} />}
    </>
  );
}
