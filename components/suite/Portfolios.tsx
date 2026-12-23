"use client";

import { useState, type FormEvent } from "react";
import { fmtCount, fmtMoney, fmtPesos } from "@/lib/format";
import type { PlatformKey } from "@/lib/platforms";
import Drawer from "./Drawer";
import Icon from "./Icon";
import Pager from "./Pager";
import PlatformChip from "./PlatformChip";
import { errorText, request } from "./request";
import { useNavigate } from "./useNavigate";
import { usePages } from "./usePages";

export interface PortfolioCampaign {
  key: string;
  platform: PlatformKey;
  id: string;
  name: string;
  context: string;
  spend: number;
  contacts: number;
  portfolioId: number | null;
}

interface Portfolio {
  id: number;
  name: string;
}

const PATH = "/api/budget-navigator/portfolios";
const ROW = 50;

/** Grupos de campañas para verlas juntas. No mueve presupuesto ni toca las cuentas. */
export default function Portfolios({ portfolios, campaigns }: { portfolios: Portfolio[]; campaigns: PortfolioCampaign[] }) {
  const { refresh } = useNavigate();
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Portfolio | null>(null);
  const [filter, setFilter] = useState<number | null>(null);
  const [state, setState] = useState<{ busy?: string; error?: string }>({});
  const list = filter === null ? campaigns : campaigns.filter((c) => c.portfolioId === filter);
  const { box, size, page, pages, setPage, from, to, height } = usePages(list.length, ROW, 124);

  async function run(busy: string, task: () => Promise<unknown>) {
    setState({ busy });
    try {
      await task();
      setState({});
      refresh();
      return true;
    } catch (err) {
      setState({ error: errorText(err) });
      return false;
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    if (name.trim() && (await run("new", () => request(PATH, "POST", { name })))) setName("");
  }

  const sum = (rows: PortfolioCampaign[]) => {
    const spend = rows.reduce((a, c) => a + c.spend, 0);
    const contacts = rows.reduce((a, c) => a + c.contacts, 0);
    return { spend, contacts, cost: contacts > 0 ? spend / contacts : null };
  };

  return (
    <>
      {state.error && <p className="ms-card ms-note bad">{state.error}</p>}
      <div className="ms-alerts">
        <section className="ms-card ms-col" style={{ alignSelf: "start" }}>
          <div className="ms-ct">
            <h2>Tus portafolios</h2>
            {filter !== null && (
              <div className="ms-ct-x">
                <button type="button" className="ms-link" onClick={() => setFilter(null)}>
                  Ver todas las campañas
                </button>
              </div>
            )}
          </div>
          {portfolios.length === 0 && <p className="ms-note ms-mut">Crea el primero, por ejemplo «Escuelas y colegios», y asígnale campañas.</p>}
          {portfolios.map((p) => {
            const rows = campaigns.filter((c) => c.portfolioId === p.id);
            const t = sum(rows);
            return (
              <div className="ms-li" key={p.id} style={filter === p.id ? { background: "var(--ms-azs)" } : undefined}>
                <button type="button" className="ms-li-t" style={{ textAlign: "left" }} aria-pressed={filter === p.id} onClick={() => { setFilter(filter === p.id ? null : p.id); setPage(0); }}>
                  <b title={p.name}>{p.name}</b>
                  <small className="ms-mut ms-num">
                    {rows.length === 0 ? "Sin campañas" : `${rows.length} ${rows.length === 1 ? "campaña" : "campañas"} · ${fmtCount(t.contacts)} contactos`}
                  </small>
                </button>
                <span className="ms-li-n ms-num">
                  <b>{fmtPesos(t.spend)}</b>
                  <small className="ms-mut">{t.cost === null ? "sin contactos" : `${fmtMoney(t.cost)} c/u`}</small>
                </span>
                <button type="button" className="ms-btn ico" aria-label={`Editar ${p.name}`} onClick={() => setEditing(p)}>
                  <Icon name="edit" size={14} />
                </button>
              </div>
            );
          })}
          <form className="ms-actions" onSubmit={create} style={{ flexWrap: "nowrap" }}>
            <div className="ms-in" style={{ height: 36 }}>
              <input value={name} maxLength={80} placeholder="Nombre del portafolio nuevo" aria-label="Nombre del portafolio nuevo" onChange={(e) => setName(e.target.value)} />
            </div>
            <button className="ms-btn p" disabled={!name.trim() || state.busy === "new"}>
              Crear
            </button>
          </form>
        </section>
        <section className="ms-card ms-col" ref={box} style={{ alignSelf: "start", overflow: "hidden" }}>
          {campaigns.length === 0 ? (
            <div className="ms-empty">
              <b>Sin campañas en los últimos 30 días</b>
              <p>En cuanto haya gasto, aquí se asignan a un portafolio.</p>
            </div>
          ) : (
            <>
              <div className="ms-ct">
                <h2>{filter === null ? "Campañas" : `Campañas de ${portfolios.find((p) => p.id === filter)?.name ?? ""}`}</h2>
                <p>Últimos 30 días. Cada campaña va en un solo portafolio.</p>
              </div>
              <table className="ms-table ms-num ms-t4">
                <colgroup>
                  <col />
                  <col style={{ width: "17%" }} />
                  <col style={{ width: "15%" }} />
                  <col style={{ width: "31%" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Campaña</th>
                    <th>Gasto</th>
                    <th>Contactos</th>
                    <th className="izq">Portafolio</th>
                  </tr>
                </thead>
                <tbody>
                  {list.slice(from, to).map((c) => (
                    <tr key={c.key} style={{ height }}>
                      <td>
                        <div className="ms-name">
                          <PlatformChip platform={c.platform} size="s" />
                          <div>
                            <div className="v" title={c.name}>{c.name}</div>
                            <div className="z">{c.context}</div>
                          </div>
                        </div>
                      </td>
                      <td className="v">{fmtPesos(c.spend)}</td>
                      <td>{fmtCount(c.contacts)}</td>
                      <td className="izq">
                        <div className="ms-in" style={{ height: 32 }}>
                          <select
                            aria-label={`Portafolio de ${c.name}`}
                            value={c.portfolioId ?? ""}
                            disabled={state.busy === c.key || portfolios.length === 0}
                            onChange={(e) =>
                              run(c.key, () =>
                                request(`${PATH}/assign`, "POST", {
                                  platform: c.platform,
                                  campaignId: c.id,
                                  portfolioId: e.target.value ? Number(e.target.value) : null,
                                })
                              )
                            }
                          >
                            <option value="">Sin portafolio</option>
                            {portfolios.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                          <Icon name="down" size={13} />
                        </div>
                      </td>
                    </tr>
                  ))}
                  {list.length === 0 && (
                    <tr style={{ height: 60 }}>
                      <td colSpan={4} className="ms-mut">Todavía no tiene campañas. Asígnalas desde «Ver todas las campañas».</td>
                    </tr>
                  )}
                </tbody>
              </table>
              {list.length > size && <Pager page={page} pages={pages} from={from} to={to} total={list.length} onPage={setPage} />}
            </>
          )}
        </section>
      </div>
      {editing && (
        <EditDrawer
          portfolio={editing}
          count={campaigns.filter((c) => c.portfolioId === editing.id).length}
          busy={state.busy === "edit"}
          onClose={() => setEditing(null)}
          onRename={async (value) => (await run("edit", () => request(`${PATH}/${editing.id}`, "PATCH", { name: value }))) && setEditing(null)}
          onDelete={async () => {
            if (await run("edit", () => request(`${PATH}/${editing.id}`, "DELETE"))) {
              setEditing(null);
              setFilter(null);
            }
          }}
        />
      )}
    </>
  );
}

function EditDrawer({
  portfolio,
  count,
  busy,
  onClose,
  onRename,
  onDelete,
}: {
  portfolio: Portfolio;
  count: number;
  busy: boolean;
  onClose: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(portfolio.name);
  const [asking, setAsking] = useState(false);
  return (
    <Drawer
      title="Editar portafolio"
      subtitle={portfolio.name}
      busy={busy}
      onClose={onClose}
      footer={
        asking ? (
          <>
            <button type="button" className="ms-btn" disabled={busy} onClick={() => setAsking(false)}>
              No, regresar
            </button>
            <button type="button" className="ms-btn r" disabled={busy} onClick={onDelete}>
              Sí, eliminar
            </button>
          </>
        ) : (
          <>
            <button type="button" className="ms-btn r" style={{ marginRight: "auto" }} disabled={busy} onClick={() => setAsking(true)}>
              Eliminar
            </button>
            <button type="button" className="ms-btn" disabled={busy} onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="ms-btn p" disabled={busy || !name.trim() || name.trim() === portfolio.name} onClick={() => onRename(name)}>
              Guardar
            </button>
          </>
        )
      }
    >
      {asking ? (
        <p>
          {count === 0 ? "No tiene campañas asignadas." : `Sus ${count} ${count === 1 ? "campaña queda" : "campañas quedan"} sin portafolio.`} Las campañas no cambian en
          Meta ni en Google.
        </p>
      ) : (
        <label className="ms-field">
          <span>Nombre</span>
          <div className="ms-in">
            <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
        </label>
      )}
    </Drawer>
  );
}
