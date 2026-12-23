"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { EntityRow } from "@/lib/entities";
import { fmtCount, fmtInt, fmtMoney, fmtPct, fmtPesos } from "@/lib/format";
import { PLATFORM_INFO } from "@/lib/platforms";
import Drawer from "./Drawer";
import Icon from "./Icon";
import KeywordBid from "./KeywordBid";
import { errorText, request } from "./request";

/** Detalle de una campaña, conjunto, anuncio o palabra clave. */
export default function EntityDrawer({
  row,
  parts = [],
  accountId,
  onOpen,
  onClose,
}: {
  row: EntityRow;
  /** Lo que cuelga de ella en el mismo periodo. */
  parts?: EntityRow[];
  accountId?: string;
  onOpen?: (row: EntityRow) => void;
  onClose: () => void;
}) {
  const blind = row.platform === "chatgpt" && row.contacts === 0;
  const facts: Array<[string, string]> = [
    ["Gasto", fmtMoney(row.spend)],
    ["Contactos", blind ? "Sin medir" : fmtCount(row.contacts)],
    ["Costo por contacto", blind ? "Sin medir" : row.cpl === null ? "Sin contactos" : fmtMoney(row.cpl)],
    ["Antes costaba", row.previousCpl === null ? "Sin dato" : fmtMoney(row.previousCpl)],
    ...(row.platform === "meta" ? ([["Leads", fmtInt(row.leads)], ["Mensajes", fmtInt(row.messages)]] as Array<[string, string]>) : []),
    ["CTR", fmtPct(row.ctr, 2)],
    ["Costo por clic", row.cpc === null ? "Sin clics" : fmtMoney(row.cpc)],
    ["Impresiones", fmtInt(row.impressions)],
    ["Clics", fmtInt(row.clicks)],
    ...(row.frequency ? ([["Veces que lo ve cada quien", row.frequency.toLocaleString("es-MX", { maximumFractionDigits: 1 })]] as Array<[string, string]>) : []),
  ];
  const campaign = row.level === "campaign" ? row.name : row.context.split(" › ")[0];

  return (
    <Drawer
      title={row.name}
      subtitle={`${PLATFORM_INFO[row.platform].name} · ${row.context}`}
      platform={row.platform}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ms-btn" onClick={onClose}>
            Cerrar
          </button>
          {row.level !== "keyword" && (
            <Link className="ms-btn p" href={`/editor?platform=${row.platform}&q=${encodeURIComponent(campaign)}`}>
              <Icon name="edit" />
              Abrir en el editor
            </Link>
          )}
        </>
      }
    >
      {row.status && row.level !== "keyword" && <span className={`ms-st ${row.active ? "on" : ""}`}>{row.status}</span>}
      <div className="ms-facts ms-num">
        {facts.map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
        {facts.length % 2 === 1 && <div />}
      </div>
      {row.level === "keyword" && accountId && <KeywordBid row={row} accountId={accountId} />}
      {row.level === "ad" && row.platform === "meta" && <AdPreview id={row.id} />}
      {parts.length > 0 && (
        <div>
          <b style={{ fontWeight: 600 }}>Cómo se reparte</b>
          <div className="ms-box ms-num" style={{ marginTop: 6 }}>
            {parts.map((c) => (
              <div key={c.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto auto" }}>
                <span title={c.name}>
                  {onOpen ? (
                    <button type="button" onClick={() => onOpen(c)}>
                      {c.name}
                    </button>
                  ) : (
                    c.name
                  )}
                </span>
                <span className="ms-mut">{fmtPesos(c.spend)}</span>
                <b style={{ fontWeight: 600 }}>{c.cpl === null ? "Sin contactos" : fmtMoney(c.cpl)}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  );
}

/** La vista previa la arma Meta: se pide solo cuando alguien la quiere ver. */
function AdPreview({ id }: { id: string }) {
  const [state, setState] = useState<{ html?: string; error?: string; loading?: boolean }>({});
  useEffect(() => setState({}), [id]);

  async function load() {
    setState({ loading: true });
    try {
      setState({ html: (await request<{ html: string }>(`/api/ad-preview?adId=${encodeURIComponent(id)}`)).html });
    } catch (err) {
      setState({ error: errorText(err) });
    }
  }

  // Meta devuelve un <iframe> firmado por su API.
  if (state.html) return <div style={{ overflowX: "auto" }} dangerouslySetInnerHTML={{ __html: state.html }} />;
  return (
    <div>
      <button type="button" className="ms-btn" onClick={load} disabled={state.loading}>
        <Icon name="eye" />
        {state.loading ? "Cargando el anuncio…" : "Ver el anuncio"}
      </button>
      {state.error && <p style={{ color: "var(--ms-rot)", fontSize: 12, marginTop: 6 }}>{state.error}</p>}
    </div>
  );
}
