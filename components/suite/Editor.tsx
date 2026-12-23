"use client";

import { Fragment, useEffect, useState } from "react";
import type { ChangeLogRow } from "@/lib/editor";
import type { EditorChanges, EditorEntity, EditorLevel, EditorPlatform } from "@/lib/editor/types";
import { fmtMoney, fmtPct } from "@/lib/format";
import { fmtDay, fmtTime, todayMx } from "@/lib/period";
import { PLATFORM_INFO, PLATFORM_KEYS, statusLabel } from "@/lib/platforms";
import ChangeReview from "./ChangeReview";
import Drawer from "./Drawer";
import { Field, NumberInput, parseNumber } from "./Fields";
import Icon from "./Icon";
import Pager from "./Pager";
import { PlatformName } from "./PlatformChip";
import { errorText, request } from "./request";
import { useChange } from "./useChange";
import { useNavigate } from "./useNavigate";

type Labels = Record<EditorLevel, string>;
type OnEdit = (entity: EditorEntity, update: (e: EditorEntity) => void) => void;

const CHILD: Record<EditorLevel, EditorLevel | null> = { campaign: "group", group: "ad", ad: null };
const PLURAL: Record<EditorLevel, string> = { campaign: "campañas", group: "grupos", ad: "anuncios" };
const HISTORY = 8;

const clean = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ended = (e: EditorEntity) => e.endDate !== null && e.endDate < todayMx();

export default function Editor({
  platform,
  available,
  labels,
  history,
  initialQuery,
}: {
  platform: EditorPlatform;
  available: EditorPlatform[];
  labels: Record<EditorPlatform, Labels>;
  history: ChangeLogRow[];
  initialQuery: string;
}) {
  const { go, refresh } = useNavigate();
  const [query, setQuery] = useState(initialQuery);
  const [onlyActive, setOnlyActive] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const [editing, setEditing] = useState<{ entity: EditorEntity; update: (e: EditorEntity) => void } | null>(null);
  const [log, setLog] = useState(false);

  return (
    <>
      <div className="ms-card ms-filters">
        <nav className="ms-tabs" aria-label="Plataforma">
          {PLATFORM_KEYS.map((p) => (
            <button
              key={p}
              type="button"
              className={p === platform ? "on" : ""}
              aria-current={p === platform ? "page" : undefined}
              disabled={!available.includes(p)}
              style={available.includes(p) ? undefined : { opacity: 0.5 }}
              title={available.includes(p) ? undefined : "Sin conectar"}
              onClick={() => go({ platform: p, q: undefined })}
            >
              <PlatformName platform={p} />
            </button>
          ))}
        </nav>
        <label className="ms-search">
          <Icon name="search" size={14} />
          <input type="text" value={query} placeholder="Buscar campaña" aria-label="Buscar campaña" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="button" className="ms-check" aria-pressed={onlyActive} onClick={() => setOnlyActive(!onlyActive)}>
          Solo activas
        </button>
        <button type="button" className="ms-check" aria-pressed={showEnded} onClick={() => setShowEnded(!showEnded)}>
          Ver finalizadas
        </button>
      </div>

      <section className="ms-card ms-col" style={{ flex: "0 1 auto", minHeight: 220, overflow: "auto", paddingTop: 12 }}>
        <table className="ms-table ms-num ms-edit">
          <colgroup>
            <col />
            <col style={{ width: "15%" }} />
            <col style={{ width: "17%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: 118 }} />
          </colgroup>
          <thead>
            <tr>
              <th>Campaña</th>
              <th className="izq">Estado</th>
              <th>Presupuesto diario</th>
              <th className="izq">Termina</th>
              <th aria-label="Editar" />
            </tr>
          </thead>
          <tbody>
            <Level
              key={platform}
              platform={platform}
              level="campaign"
              depth={0}
              labels={labels[platform]}
              filter={{ words: clean(query).split(/\s+/).filter(Boolean), onlyActive, showEnded }}
              onEdit={(entity, update) => setEditing({ entity, update })}
            />
          </tbody>
        </table>
      </section>

      <section className="ms-card ms-col" style={{ flex: "none" }}>
        <div className="ms-ct">
          <h2>Últimos cambios</h2>
          {history.length > 0 && (
            <div className="ms-ct-x">
              <button type="button" className="ms-link" onClick={() => setLog(true)}>
                Ver historial
              </button>
            </div>
          )}
        </div>
        {history.length === 0 ? (
          <p className="ms-note ms-mut">Todavía no se ha aplicado ningún cambio desde aquí.</p>
        ) : (
          <table className="ms-table ms-num">
            <colgroup>
              <col style={{ width: "34%" }} />
              <col />
              <col style={{ width: "14%" }} />
              <col style={{ width: 118 }} />
            </colgroup>
            <tbody>
              {history.slice(0, 3).map((h) => (
                <tr key={h.id} style={{ height: 38 }}>
                  <td className="v" title={h.entity_name}>{h.entity_name}</td>
                  <td className="izq" title={describe(h)}>{describe(h)}</td>
                  <td className="ms-mut">{fmtTime(h.created_at)}</td>
                  <td>
                    <Result row={h} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {editing && (
        <EditDrawer
          platform={platform}
          entity={editing.entity}
          label={labels[platform][editing.entity.level]}
          onClose={() => setEditing(null)}
          onApplied={(e) => {
            editing.update(e);
            refresh();
          }}
        />
      )}
      {log && <HistoryDrawer rows={history} labels={labels} onClose={() => setLog(false)} />}
    </>
  );
}

const plainStatus = (v: string) => v.replace(/ \([A-Z_]+\)$/, "");
const describe = (h: ChangeLogRow) => h.changes.map((c) => `${c.label} de ${plainStatus(c.from)} a ${plainStatus(c.to)}`).join(" · ");

function Result({ row }: { row: ChangeLogRow }) {
  return row.status === "success" ? (
    <span className="ms-tag good">Aplicado</span>
  ) : (
    <span className="ms-tag bad" title={row.error ?? undefined}>
      No se aplicó
    </span>
  );
}

function Level({
  platform,
  level,
  parentId,
  depth,
  labels,
  filter,
  onEdit,
}: {
  platform: EditorPlatform;
  level: EditorLevel;
  parentId?: string;
  depth: number;
  labels: Labels;
  /** Solo en las campañas. */
  filter?: { words: string[]; onlyActive: boolean; showEnded: boolean };
  onEdit: OnEdit;
}) {
  const [items, setItems] = useState<EditorEntity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams({ platform, level, ...(parentId ? { parentId } : {}) });
    setError(null);
    request<{ entities: EditorEntity[] }>(`/api/editor/entities?${qs}`)
      .then((r) => live && setItems(r.entities))
      .catch((err) => live && setError(errorText(err)));
    return () => {
      live = false;
    };
  }, [platform, level, parentId, attempt]);

  const pad = 16 + depth * 26;
  const message = (text: React.ReactNode) => (
    <tr style={{ height: 46 }}>
      <td colSpan={5} style={{ paddingLeft: pad + 34, whiteSpace: "normal" }} className="ms-mut">
        {text}
      </td>
    </tr>
  );
  if (error) {
    return message(
      <>
        <span style={{ color: "var(--ms-rot)" }}>{error}</span>{" "}
        <button type="button" className="ms-link" onClick={() => setAttempt((n) => n + 1)}>
          Intentar otra vez
        </button>
      </>
    );
  }
  if (!items) return message(depth === 0 ? `Leyendo las campañas de ${PLATFORM_INFO[platform].name}…` : `Leyendo sus ${PLURAL[level]}…`);

  const rank = (e: EditorEntity) => (ended(e) ? 2 : e.status === "active" ? 0 : 1);
  const visible = items
    .filter((e) => !filter || filter.showEnded || !ended(e))
    .filter((e) => !filter?.onlyActive || e.status === "active")
    .filter((e) => !filter || filter.words.every((w) => clean(e.name).includes(w)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "es"));
  if (visible.length === 0) {
    return message(items.length === 0 ? `No tiene ${PLURAL[level]}.` : `Ninguna de las ${items.length} campañas coincide con la búsqueda o los filtros.`);
  }

  const child = CHILD[level];
  return visible.map((e) => {
    const shown = open.has(e.id);
    return (
      <Fragment key={e.id}>
        <tr style={{ height: depth ? 40 : 48 }} className={depth ? "h" : ""}>
          <td style={{ paddingLeft: pad }}>
            <div className="ms-name">
              {child && e.hasChildren ? (
                <button
                  type="button"
                  className={`ms-exp ${shown ? "on" : ""}`}
                  aria-expanded={shown}
                  aria-label={`${shown ? "Ocultar" : "Ver"} ${PLURAL[child]} de ${e.name}`}
                  onClick={() =>
                    setOpen((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(e.id)) next.add(e.id);
                      return next;
                    })
                  }
                >
                  <Icon name="right" size={14} />
                </button>
              ) : (
                <span style={{ width: 24, flex: "none" }} />
              )}
              <div>
                <div className={depth ? "ms-ell" : "v"} title={e.name}>{e.name}</div>
                {depth > 0 && <div className="z">{labels[level]}</div>}
              </div>
            </div>
          </td>
          <td className="izq">
            <span className={`ms-st ${e.status === "active" && !ended(e) ? "on" : ""}`} title={statusLabel(e.rawStatus)}>
              {ended(e) ? "Finalizada" : e.status === "active" ? (["ACTIVE", "ENABLED"].includes(e.rawStatus.toUpperCase()) ? "Activa" : statusLabel(e.rawStatus)) : e.status === "paused" ? "Pausada" : statusLabel(e.rawStatus)}
            </span>
          </td>
          <td title={e.budgetNote}>
            {e.dailyBudget !== null ? <span className="v">{fmtMoney(e.dailyBudget)}</span> : <span className="ms-mut">{level === "campaign" ? "En sus conjuntos" : level === "group" ? "De la campaña" : ""}</span>}
          </td>
          <td className="izq ms-mut">{e.endDate ? fmtDay(e.endDate) : e.endDateEditable ? "Sin fecha" : ""}</td>
          <td>
            <button
              type="button"
              className="ms-btn s"
              aria-label={`Editar ${e.name}`}
              onClick={() => onEdit(e, (next) => setItems((prev) => (prev ?? []).map((x) => (x.id === next.id ? next : x))))}
            >
              <Icon name="edit" size={13} />
              Editar
            </button>
          </td>
        </tr>
        {shown && child && <Level platform={platform} level={child} parentId={e.id} depth={depth + 1} labels={labels} onEdit={onEdit} />}
      </Fragment>
    );
  });
}

function EditDrawer({
  platform,
  entity,
  label,
  onClose,
  onApplied,
}: {
  platform: EditorPlatform;
  entity: EditorEntity;
  label: string;
  onClose: () => void;
  onApplied: (e: EditorEntity) => void;
}) {
  const change = useChange(platform, entity.level, entity.id);
  const [name, setName] = useState(entity.name);
  const [status, setStatus] = useState(entity.status);
  const [budget, setBudget] = useState(entity.dailyBudget === null ? "" : String(entity.dailyBudget));
  const [endDate, setEndDate] = useState(entity.endDate ?? "");
  const amount = parseNumber(budget);
  const confirming = change.phase === "confirm" || change.phase === "applying" || change.phase === "done";

  const changes: EditorChanges = {};
  if (entity.nameEditable && name.trim() !== entity.name) changes.name = name.trim();
  if (status !== entity.status && status !== "other") changes.status = status;
  if (entity.budgetEditable && amount !== null && amount !== entity.dailyBudget) changes.dailyBudget = amount;
  if (entity.endDateEditable && endDate !== (entity.endDate ?? "") && (endDate !== "" || entity.endDateClearable)) {
    changes.endDate = endDate === "" ? null : endDate;
  }
  const dirty = Object.keys(changes).length > 0;

  const move =
    amount !== null && amount > 0 && entity.dailyBudget
      ? amount === entity.dailyBudget
        ? "sin cambio"
        : `${amount > entity.dailyBudget ? "sube" : "baja"} ${fmtPct(Math.abs(amount / entity.dailyBudget - 1) * 100, 0)}`
      : "";

  return (
    <Drawer
      title={change.phase === "done" ? "Listo" : confirming ? "Revisa el cambio" : `Editar ${label.toLowerCase()}`}
      subtitle={entity.name}
      platform={platform}
      busy={change.busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ms-btn" disabled={change.busy} onClick={change.phase === "confirm" ? change.back : onClose}>
            {change.phase === "done" ? "Cerrar" : change.phase === "confirm" || change.phase === "applying" ? "Volver" : "Cancelar"}
          </button>
          {!confirming && (
            <button
              type="button"
              className="ms-btn p"
              disabled={change.busy || !dirty}
              onClick={() => {
                if (changes.dailyBudget !== undefined && !(changes.dailyBudget >= 1)) return change.setError("El presupuesto diario debe ser de al menos $1.");
                void change.review(changes);
              }}
            >
              {change.phase === "reading" ? "Leyendo cómo está ahora…" : "Revisar cambios"}
            </button>
          )}
          {(change.phase === "confirm" || change.phase === "applying") && (
            <button
              type="button"
              className="ms-btn p"
              disabled={change.busy}
              onClick={async () => {
                const next = await change.apply();
                if (next) onApplied(next);
              }}
            >
              {change.phase === "applying" ? "Aplicando…" : "Confirmar y aplicar"}
            </button>
          )}
        </>
      }
    >
      {confirming ? (
        <ChangeReview change={change} platform={platform} />
      ) : (
        <>
          <Field label="Nombre" hint={entity.nameEditable ? undefined : "En esta plataforma el nombre no se puede cambiar desde aquí."}>
            <div className={`ms-in ${entity.nameEditable ? "" : "ro"}`}>
              <input value={name} maxLength={400} disabled={!entity.nameEditable} onChange={(e) => setName(e.target.value)} />
            </div>
          </Field>
          <div className="ms-field">
            <span>Estado</span>
            <div className="ms-tabs">
              <button type="button" className={status === "active" ? "on" : ""} aria-pressed={status === "active"} onClick={() => setStatus("active")}>
                Activa
              </button>
              <button type="button" className={status === "paused" ? "on" : ""} aria-pressed={status === "paused"} onClick={() => setStatus("paused")}>
                Pausada
              </button>
            </div>
            {statusLabel(entity.rawStatus) !== { active: "Activa", paused: "Pausada", other: "" }[entity.status] && (
              <small>Hoy: {statusLabel(entity.rawStatus)}</small>
            )}
          </div>
          {entity.level !== "ad" && (
            <Field
              label="Presupuesto diario"
              hint={entity.budgetEditable ? (amount ? `Al mes: ${fmtMoney(amount * 30)}${move ? ` · ${move}` : ""}${entity.budgetNote ? `. ${entity.budgetNote}` : ""}` : entity.budgetNote) : undefined}
            >
              {entity.budgetEditable ? (
                <NumberInput label="Presupuesto diario" prefix="$" suffix="MXN" value={budget} onChange={setBudget} />
              ) : (
                <div className="ms-in ro" title={entity.budgetNote}>
                  <span className="ms-ell">{entity.budgetNote ?? "No se maneja aquí"}</span>
                </div>
              )}
            </Field>
          )}
          {entity.endDateEditable && (
            <Field
              label="Termina"
              hint={`Termina a las 23:59 de ese día.${endDate === "" ? " Hoy no tiene fecha de fin." : entity.endDateClearable ? " Déjala vacía para quitarla." : ""}`}
            >
              <div className="ms-in">
                <input type="date" value={endDate} min={todayMx()} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </Field>
          )}
        </>
      )}
      {change.error && <p className="ms-card ms-note bad">{change.error}</p>}
    </Drawer>
  );
}

function HistoryDrawer({ rows, labels, onClose }: { rows: ChangeLogRow[]; labels: Record<EditorPlatform, Labels>; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const from = page * HISTORY;
  const shown = rows.slice(from, from + HISTORY);
  return (
    <Drawer wide title="Historial de cambios" subtitle="Lo que se ha cambiado desde la Media Suite" onClose={onClose}>
      <div className="ms-box">
        {shown.map((h) => (
          <div key={h.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto", padding: "10px 14px" }}>
            <div style={{ minWidth: 0 }}>
              <b style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{h.entity_name}</b>
              <p className="ms-num" style={{ overflowWrap: "anywhere" }}>{describe(h)}</p>
              {h.error && <p style={{ color: "var(--ms-rot)", fontSize: 12 }}>{h.error}</p>}
            </div>
            <div style={{ textAlign: "right" }}>
              <Result row={h} />
              <p className="ms-mut ms-num" style={{ fontSize: 12, marginTop: 3 }}>
                {PLATFORM_INFO[h.platform].short} · {labels[h.platform][h.level]}
                <br />
                {fmtTime(h.created_at)}
              </p>
            </div>
          </div>
        ))}
      </div>
      <Pager page={page} pages={Math.ceil(rows.length / HISTORY)} from={from} to={from + shown.length} total={rows.length} onPage={setPage} />
    </Drawer>
  );
}
