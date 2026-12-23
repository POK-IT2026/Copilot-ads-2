"use client";

import Link from "next/link";
import { useState } from "react";
import type { AlertEvidence as Evidence } from "@/lib/alertEvidence";
import type { AlertGroup, AlertStatus } from "@/lib/alerts";
import { WATCHED } from "@/lib/alertRules";
import { fmtRange, fmtTime } from "@/lib/period";
import { PLATFORM_INFO, type PlatformKey } from "@/lib/platforms";
import ActionDrawer, { ACTION_TEXT } from "./ActionDrawer";
import AlertEvidence, { AlertFacts, hint } from "./AlertEvidence";
import AlertMeasure from "./AlertMeasure";
import Drawer from "./Drawer";
import Pager from "./Pager";
import PlatformChip, { PlatformName } from "./PlatformChip";
import Popover, { Options } from "./Popover";
import { errorText, request } from "./request";
import { useNavigate } from "./useNavigate";
import { usePages } from "./usePages";

const TABS: Array<{ key: AlertStatus; label: string }> = [
  { key: "pending", label: "Pendientes" },
  { key: "done", label: "Hechas" },
  { key: "discarded", label: "Descartadas" },
];
const ROW = 86;

type Dialog = { type: "done" } | { type: "action"; action: AlertGroup["actions"][number] } | null;

export default function AlertsBoard({
  groups,
  evidence,
  initial,
  platform,
}: {
  groups: Record<AlertStatus, AlertGroup[]>;
  evidence: Record<string, Evidence>;
  initial?: string;
  platform: PlatformKey | "all";
}) {
  const { go, refresh } = useNavigate();
  const [tab, setTab] = useState<AlertStatus>("pending");
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState(initial ?? "");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const off = groups.pending.filter((g) => !g.active).length;
  const list = groups[tab].filter((g) => tab !== "pending" || paused || g.active);
  // La liga «Ver» del Resumen abre la página donde está esa alerta.
  const focus = Math.max(0, list.findIndex((g) => g.key === initial));
  const { box, size, page, pages, setPage, from, to } = usePages(list.length, ROW, 46, { min: 3, focus, below: ".ms-rules" });
  const alert = list.find((g) => g.key === selected) ?? list[from] ?? null;
  const count = (key: AlertStatus) => (key === "pending" ? groups.pending.length - (paused ? 0 : off) : groups[key].length);

  async function mark(status: AlertStatus, note?: string) {
    if (!alert) return;
    setBusy(true);
    setError(null);
    try {
      await request("/api/recommendations", "PATCH", { platform: alert.platform, ids: alert.ids, status, note });
      setDialog(null);
      setSelected("");
      refresh();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="ms-card ms-filters">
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
                setSelected("");
                setPage(0);
              }}
            >
              {t.label} <span className="ms-num">{count(t.key)}</span>
            </button>
          ))}
        </div>
        <Popover
          className={`ms-f ${platform === "all" ? "" : "on"}`}
          label={
            <>
              <span className="ms-hide-2">Plataforma</span>
              <b>{platform === "all" ? "Todas" : <PlatformName platform={platform} />}</b>
            </>
          }
        >
          {(close) => (
            <Options
              value={platform}
              options={[
                { key: "all", label: "Todas" },
                { key: "meta", label: <PlatformName platform="meta" /> },
                { key: "google", label: <PlatformName platform="google" /> },
              ]}
              onPick={(k) => {
                go({ plataforma: k === "all" ? undefined : k, ver: undefined });
                close();
              }}
            />
          )}
        </Popover>
        {tab === "pending" && off > 0 && (
          <button type="button" className="ms-check" aria-pressed={paused} onClick={() => setPaused(!paused)}>
            Incluir pausadas <span className="ms-num">{off}</span>
          </button>
        )}
        {alert?.range && (
          <span className="ms-filters-note ms-num ms-hide-1">
            Con los datos del {fmtRange(alert.range.dateFrom, alert.range.dateTo)}
          </span>
        )}
      </div>

      {list.length === 0 ? (
        <section className="ms-card">
          <div className="ms-empty">
            <b>{tab === "pending" ? "Nada pendiente" : "Nada por aquí todavía"}</b>
            <p>
              {tab === "pending"
                ? "Las campañas activas están dentro de lo esperado. Se revisa en cada sincronización, cada hora."
                : tab === "done"
                  ? "Aquí queda lo que se atendió, con la nota de qué se hizo."
                  : "Aquí queda lo que se descartó. Se puede regresar a Pendientes."}
            </p>
          </div>
          <Watched />
        </section>
      ) : (
        <div className="ms-alerts">
          <section className="ms-card ms-col" ref={box}>
            <div className="ms-list">
              {list.slice(from, to).map((g) => (
                <button
                  key={g.key}
                  type="button"
                  className={`ms-alert ${g === alert ? "on" : ""}`}
                  aria-current={g === alert}
                  onClick={() => {
                    setSelected(g.key);
                    setError(null);
                  }}
                >
                  <span className="ms-alert-1">
                    <PlatformChip platform={g.platform} size="s" />
                    <span className={`ms-tag ${g.kind}`}>{g.tag}</span>
                    <small className="ms-num">
                      {g.resolvedAt ? fmtTime(g.resolvedAt) : !g.active ? "Pausada" : g.ids.length > 1 ? `${g.ids.length} avisos` : ""}
                    </small>
                  </span>
                  <b title={g.name}>{g.name}</b>
                  <p>{g.title}</p>
                </button>
              ))}
            </div>
            {list.length > size && (
              <Pager
                page={page}
                pages={pages}
                from={from}
                to={to}
                total={list.length}
                onPage={(p) => {
                  setPage(p);
                  setSelected("");
                }}
              />
            )}
            <Watched />
          </section>
          {alert && (
            <Detail
              key={alert.key}
              alert={alert}
              evidence={evidence[alert.key]}
              tab={tab}
              busy={busy}
              error={dialog ? null : error}
              onAction={(action) => setDialog({ type: "action", action })}
              onDone={() => setDialog({ type: "done" })}
              onMark={mark}
            />
          )}
        </div>
      )}

      {alert && dialog?.type === "action" && (
        <ActionDrawer
          alert={alert}
          action={dialog.action}
          onClose={() => {
            setDialog(null);
            refresh();
          }}
        />
      )}
      {alert && dialog?.type === "done" && (
        <DoneDrawer alert={alert} busy={busy} error={error} onClose={() => setDialog(null)} onSave={(note) => mark("done", note)} />
      )}
    </>
  );
}

function Watched() {
  return (
    <div className="ms-rules ms-num">
      <b>Qué se vigila en cada sincronización</b>
      {WATCHED.flatMap(([what, limit]) => [<span key={what}>{what}</span>, <span key={limit}>{limit}</span>])}
    </div>
  );
}

/** "También pasa en…" y los otros avisos de sus conjuntos y anuncios, sin repetir la lista. */
function others(alert: AlertGroup): string {
  const inside = alert.children.filter((c) => c.name !== alert.target?.name);
  const same = inside.filter((c) => c.title === alert.title).length;
  const rest = new Map<string, number>();
  for (const c of inside) if (c.title !== alert.title) rest.set(c.title, (rest.get(c.title) ?? 0) + 1);
  const where = alert.platform === "meta" ? ["conjuntos y anuncios", "conjuntos o anuncios"] : ["grupos", "grupos"];
  const list = [...rest].map(([title, n]) => `${title.toLowerCase()} (${n})`).join(", ");
  return [
    same > 1 ? ` También pasa en ${same} de sus ${where[0]}, así que no es uno suelto.` : "",
    list ? ` En sus ${where[1]} hay además: ${list}.` : "",
  ].join("");
}

function Detail({
  alert,
  evidence,
  tab,
  busy,
  error,
  onAction,
  onDone,
  onMark,
}: {
  alert: AlertGroup;
  evidence?: Evidence;
  tab: AlertStatus;
  busy: boolean;
  error: string | null;
  onAction: (action: AlertGroup["actions"][number]) => void;
  onDone: () => void;
  onMark: (status: AlertStatus) => void;
}) {
  const figures = evidence?.own ?? alert.figures;
  const detail = `${alert.detail}${alert.active ? "" : " Ya está pausada."}${alert.target ? others(alert) : ""}`;
  const todo = `${alert.todo}${evidence ? hint(alert, evidence) : ""}`;
  return (
    <section className="ms-card ms-col">
      <div className="ms-detail">
        <div className="ms-detail-h">
          <PlatformChip platform={alert.platform} size="l" />
          <div>
            <h2>{alert.name}</h2>
            <p title={detail}>{detail}</p>
          </div>
          <span className={`ms-tag ${alert.kind}`}>{alert.tag}</span>
        </div>
        {alert.target && figures && <AlertFacts own={figures} total={evidence?.total ?? null} platform={PLATFORM_INFO[alert.platform].short} />}
        <div className="ms-todo">
          <b>{tab === "pending" ? "Qué hacer" : tab === "done" ? "Qué se hizo" : "Descartada"}</b>
          {tab === "pending" ? (
            <p title={todo}>{todo}</p>
          ) : (
            <p>
              {alert.note ?? "Sin nota."} <span className="ms-mut ms-num">{fmtTime(alert.resolvedAt)}</span>
            </p>
          )}
        </div>
        {!alert.target ? <AlertMeasure campaigns={alert.children} /> : evidence && <AlertEvidence alert={alert} evidence={evidence} tab={tab} />}
        {error && <p className="ms-card ms-note bad">{error}</p>}
      </div>
      <div className="ms-actions">
        {tab === "pending" ? (
          <>
            {alert.actions.map((a, i) => (
              <button key={a.action} type="button" className={`ms-btn ${i === 0 ? "p" : ""}`} disabled={busy} onClick={() => onAction(a)}>
                {ACTION_TEXT[a.action]}
              </button>
            ))}
            <button type="button" className="ms-btn" disabled={busy} onClick={onDone}>
              Marcar como hecha
            </button>
          </>
        ) : (
          <button type="button" className="ms-btn" disabled={busy} onClick={() => onMark("pending")}>
            Regresar a Pendientes
          </button>
        )}
        <span className="ms-actions-x">
          {alert.target && (
            <Link className="ms-btn" href={`/editor?platform=${alert.platform}&q=${encodeURIComponent(alert.name)}`}>
              Abrir en el editor
            </Link>
          )}
          {tab === "pending" && (
            <button type="button" className="ms-btn" disabled={busy} onClick={() => onMark("discarded")}>
              Descartar
            </button>
          )}
        </span>
      </div>
    </section>
  );
}

function DoneDrawer({
  alert,
  busy,
  error,
  onClose,
  onSave,
}: {
  alert: AlertGroup;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Drawer
      title="Marcar como hecha"
      subtitle={alert.name}
      platform={alert.platform}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ms-btn" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="ms-btn p" disabled={busy || note.trim() === ""} onClick={() => onSave(note)}>
            {busy ? "Guardando…" : "Marcar como hecha"}
          </button>
        </>
      }
    >
      <label className="ms-field">
        <span>¿Qué se hizo?</span>
        <textarea className="ms-area" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Por ejemplo: se cambió el video y se bajó a $600 al día" />
        <small>
          {alert.ids.length > 1 ? `Se marcan juntos sus ${alert.ids.length} avisos. ` : ""}No vuelve a salir en 7 días, aunque el problema siga.
        </small>
      </label>
      {error && <p className="ms-card ms-note bad">{error}</p>}
    </Drawer>
  );
}
