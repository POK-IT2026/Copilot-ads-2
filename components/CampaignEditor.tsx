"use client";

import { apiFetch } from "@/lib/api-fetch";
import { Fragment, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fmtMoney } from "@/lib/format";
import type {
  ChangeLine,
  EditorChanges,
  EditorEntity,
  EditorLevel,
  EditorPlatform,
} from "@/lib/editor/types";

const CHILD: Record<EditorLevel, EditorLevel | null> = { campaign: "group", group: "ad", ad: null };

const STATUS_STYLE: Record<EditorEntity["status"], string> = {
  active: "bg-good/15 text-good-ink",
  paused: "bg-page text-muted",
  other: "bg-warning/15 text-ink-2",
};
const STATUS_TEXT: Record<EditorEntity["status"], string> = {
  active: "Activa",
  paused: "Pausada",
  other: "Otro",
};

interface Props {
  platform: EditorPlatform;
  levelLabels: Record<EditorLevel, string>;
}

export default function CampaignEditor({ platform, levelLabels }: Props) {
  const [editing, setEditing] = useState<{
    entity: EditorEntity;
    onUpdated: (e: EditorEntity) => void;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [hideEnded, setHideEnded] = useState(true);
  const [onlyActive, setOnlyActive] = useState(false);

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar campaña…"
          aria-label="Buscar campaña"
          className="h-9 w-64 rounded-md border border-line bg-surface px-2.5 text-sm text-ink"
        />
        <label className="flex items-center gap-1.5 text-xs text-ink-2">
          <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
          Solo activas
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink-2">
          <input type="checkbox" checked={hideEnded} onChange={(e) => setHideEnded(e.target.checked)} />
          Ocultar finalizadas
        </label>
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-max text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th className="px-3 py-2.5 font-medium">Nombre</th>
              <th className="px-3 py-2.5 font-medium">Estado</th>
              <th className="px-3 py-2.5 text-right font-medium">Presupuesto diario</th>
              <th className="px-3 py-2.5 font-medium">Fin</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            <EntityList
              platform={platform}
              level="campaign"
              depth={0}
              filter={{ query, hideEnded, onlyActive }}
              levelLabels={levelLabels}
              onEdit={(entity, onUpdated) => setEditing({ entity, onUpdated })}
            />
          </tbody>
        </table>
      </div>
      {editing && (
        <EditDialog
          platform={platform}
          entity={editing.entity}
          levelLabel={levelLabels[editing.entity.level]}
          onClose={() => setEditing(null)}
          onUpdated={(e) => {
            editing.onUpdated(e);
            setEditing({ ...editing, entity: e });
          }}
        />
      )}
    </>
  );
}

function EntityList({
  platform,
  level,
  parentId,
  depth,
  levelLabels,
  onEdit,
  filter,
}: {
  platform: EditorPlatform;
  level: EditorLevel;
  parentId?: string;
  depth: number;
  /** Solo se aplica en el nivel de campañas. */
  filter?: { query: string; hideEnded: boolean; onlyActive: boolean };
  levelLabels: Record<EditorLevel, string>;
  onEdit: (entity: EditorEntity, onUpdated: (e: EditorEntity) => void) => void;
}) {
  const [items, setItems] = useState<EditorEntity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    const qs = new URLSearchParams({ platform, level });
    if (parentId) qs.set("parentId", parentId);
    apiFetch(`/api/editor/entities?${qs}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? `Error ${r.status}`);
        setItems(data.entities);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [platform, level, parentId]);

  const pad = { paddingLeft: `${0.75 + depth * 1.5}rem` };

  if (error) {
    return (
      <tr>
        <td colSpan={5} className="px-3 py-2 text-sm text-critical" style={pad}>
          {error}
        </td>
      </tr>
    );
  }
  if (!items) {
    return (
      <tr>
        <td colSpan={5} className="px-3 py-2 text-sm text-muted" style={pad}>
          Cargando {levelLabels[level].toLowerCase()}s…
        </td>
      </tr>
    );
  }
  if (items.length === 0) {
    return (
      <tr>
        <td colSpan={5} className="px-3 py-2 text-sm text-muted" style={pad}>
          Sin {levelLabels[level].toLowerCase()}s.
        </td>
      </tr>
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const isEnded = (e: EditorEntity) => e.endDate !== null && e.endDate < today;
  const q = filter?.query.trim().toLowerCase() ?? "";
  const visible = items
    .filter((e) => !filter || !filter.hideEnded || !isEnded(e))
    .filter((e) => !filter || !filter.onlyActive || e.status === "active")
    .filter((e) => !q || e.name.toLowerCase().includes(q))
    .sort((a, b) => {
      const rank = (e: EditorEntity) => (e.status === "active" && !isEnded(e) ? 0 : e.status === "active" ? 1 : 2);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });

  if (visible.length === 0) {
    return (
      <tr>
        <td colSpan={5} className="px-3 py-2 text-sm text-muted" style={pad}>
          Ninguna coincide con los filtros ({items.length} en total).
        </td>
      </tr>
    );
  }

  const child = CHILD[level];
  return (
    <>
      {visible.map((item) => {
        const open = expanded.has(item.id);
        const replace = (e: EditorEntity) =>
          setItems((prev) => (prev ?? []).map((x) => (x.id === e.id ? e : x)));
        return (
          <Fragment key={item.id}>
            <tr className="border-b border-line/60 hover:bg-page/60">
              <td className="px-3 py-2" style={pad}>
                <div className="flex items-center gap-2">
                  {child && item.hasChildren ? (
                    <button
                      type="button"
                      onClick={() =>
                        setExpanded((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.id)) next.delete(item.id);
                          else next.add(item.id);
                          return next;
                        })
                      }
                      aria-expanded={open}
                      aria-label={open ? "Contraer" : `Ver ${levelLabels[child].toLowerCase()}s`}
                      className="flex h-5 w-5 items-center justify-center rounded text-muted hover:bg-page hover:text-ink"
                    >
                      {open ? "▾" : "▸"}
                    </button>
                  ) : (
                    <span className="w-5" />
                  )}
                  <span className="text-[11px] uppercase tracking-wide text-muted">
                    {levelLabels[level]}
                  </span>
                  <span className="font-medium text-ink">{item.name}</span>
                </div>
              </td>
              <td className="px-3 py-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_STYLE[item.status]}`}
                  title={item.rawStatus}
                >
                  {STATUS_TEXT[item.status]}
                </span>
                {isEnded(item) && (
                  <span className="ml-1.5 rounded bg-page px-1.5 py-0.5 text-xs text-muted">Finalizada</span>
                )}
              </td>
              <td className="px-3 py-2 text-right [font-variant-numeric:tabular-nums]">
                {item.dailyBudget !== null ? (
                  <span className="text-ink">{fmtMoney(item.dailyBudget)}</span>
                ) : (
                  <span className="text-xs text-muted" title={item.budgetNote}>
                    —
                  </span>
                )}
              </td>
              <td className="px-3 py-2 text-ink-2">{item.endDate ?? "—"}</td>
              <td className="px-3 py-2 text-right">
                <button
                  type="button"
                  onClick={() => onEdit(item, replace)}
                  className="rounded-md border border-accent/40 px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent/10"
                >
                  Editar
                </button>
              </td>
            </tr>
            {open && child && (
              <EntityList
                platform={platform}
                level={child}
                parentId={item.id}
                depth={depth + 1}
                levelLabels={levelLabels}
                onEdit={onEdit}
              />
            )}
          </Fragment>
        );
      })}
    </>
  );
}

type Phase = "edit" | "previewing" | "confirm" | "applying" | "done";

function EditDialog({
  platform,
  entity,
  levelLabel,
  onClose,
  onUpdated,
}: {
  platform: EditorPlatform;
  entity: EditorEntity;
  levelLabel: string;
  onClose: () => void;
  onUpdated: (e: EditorEntity) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(entity.name);
  const [status, setStatus] = useState<"active" | "paused" | "">(
    entity.status === "other" ? "" : entity.status
  );
  const [budget, setBudget] = useState(entity.dailyBudget?.toFixed(2) ?? "");
  const [endDate, setEndDate] = useState(entity.endDate ?? "");
  const [phase, setPhase] = useState<Phase>("edit");
  const [preview, setPreview] = useState<{ lines: ChangeLine[]; warnings: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function collectChanges(): EditorChanges {
    const changes: EditorChanges = {};
    if (entity.nameEditable && name.trim() !== entity.name) changes.name = name.trim();
    if (status && status !== entity.status) changes.status = status;
    if (entity.budgetEditable && budget !== "" && Number(budget) !== entity.dailyBudget) {
      changes.dailyBudget = Number(budget);
    }
    if (entity.endDateEditable && endDate !== (entity.endDate ?? "")) {
      changes.endDate = endDate === "" ? null : endDate;
    }
    return changes;
  }

  async function review() {
    const changes = collectChanges();
    if (Object.keys(changes).length === 0) {
      setError("No hay cambios.");
      return;
    }
    setPhase("previewing");
    setError(null);
    try {
      const res = await apiFetch("/api/editor/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, level: entity.level, id: entity.id, changes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      if (data.lines.length === 0) throw new Error("No hay cambios respecto al estado actual.");
      setPreview({ lines: data.lines, warnings: data.warnings });
      setPhase("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("edit");
    }
  }

  async function confirm() {
    if (!preview) return;
    setPhase("applying");
    setError(null);
    try {
      const res = await apiFetch("/api/editor/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          level: entity.level,
          id: entity.id,
          changes: collectChanges(),
          confirmed: preview.lines,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      onUpdated(data.entity);
      setPhase("done");
      router.refresh(); // refresca el historial
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("edit");
      setPreview(null);
    }
  }

  const busy = phase === "previewing" || phase === "applying";
  const input = "mt-1 block h-9 w-full rounded-md border border-line bg-surface px-2.5 text-sm text-ink disabled:bg-page disabled:text-muted";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-6"
      onClick={() => !busy && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={`Editar ${levelLabel}`}
    >
      <div className="w-full max-w-md rounded-lg bg-surface p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <p className="text-xs uppercase tracking-wide text-muted">Editar {levelLabel}</p>
        <p className="mt-0.5 font-medium text-ink">{entity.name}</p>
        <p className="mt-0.5 text-xs text-muted">
          Los cambios se aplican sobre la cuenta real después de confirmar.
        </p>

        {(phase === "edit" || phase === "previewing") && (
          <div className="mt-4 space-y-3">
            <label className="block text-xs font-medium text-ink-2">
              Nombre
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!entity.nameEditable}
                className={input}
              />
              {!entity.nameEditable && (
                <span className="mt-1 block text-[11px] text-muted">No editable para este tipo de elemento.</span>
              )}
            </label>
            <label className="block text-xs font-medium text-ink-2">
              Estado <span className="font-normal text-muted">(actual: {entity.rawStatus})</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as "active" | "paused" | "")}
                className={input}
              >
                {status === "" && <option value="">Sin cambio</option>}
                <option value="active">Activa</option>
                <option value="paused">Pausada</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-ink-2">
              Presupuesto diario
              <input
                type="number"
                min="1"
                step="0.01"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                disabled={!entity.budgetEditable}
                className={input}
              />
              {entity.budgetNote && (
                <span className="mt-1 block text-[11px] text-muted">{entity.budgetNote}</span>
              )}
            </label>
            {entity.endDateEditable && (
              <label className="block text-xs font-medium text-ink-2">
                Fecha de fin
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={input}
                />
                <span className="mt-1 block text-[11px] text-muted">
                  Termina a las 23:59 en la zona horaria de la cuenta.
                  {entity.endDateClearable ? " Déjala vacía para quitarla." : ""}
                </span>
              </label>
            )}
          </div>
        )}

        {(phase === "confirm" || phase === "applying" || phase === "done") && preview && (
          <div className="mt-4 rounded-md bg-page p-3">
            <p className="mb-2 text-xs font-medium text-ink-2">
              {phase === "done" ? "Aplicado:" : "Se va a cambiar:"}
            </p>
            <ul className="space-y-1.5 text-sm">
              {preview.lines.map((l) => (
                <li key={l.field}>
                  <span className="text-muted">{l.label}: </span>
                  <span className="text-ink-2 line-through decoration-muted/60">{l.from}</span>
                  <span className="mx-1.5 text-muted">→</span>
                  <span className="font-medium text-ink">{l.to}</span>
                </li>
              ))}
            </ul>
            {phase !== "done" &&
              preview.warnings.map((w) => (
                <p key={w} className="mt-2 text-xs font-medium text-warning">
                  ⚠ {w}
                </p>
              ))}
          </div>
        )}

        {error && <p className="mt-3 text-sm text-critical">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={phase === "confirm" ? () => setPhase("edit") : onClose}
            disabled={busy}
            className="rounded-md border border-line px-3 py-1.5 text-xs text-ink-2 hover:bg-page disabled:opacity-50"
          >
            {phase === "done" ? "Cerrar" : phase === "confirm" ? "Volver" : "Cancelar"}
          </button>
          {(phase === "edit" || phase === "previewing") && (
            <button
              type="button"
              onClick={review}
              disabled={busy}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {phase === "previewing" ? "Consultando…" : "Revisar cambios"}
            </button>
          )}
          {(phase === "confirm" || phase === "applying") && (
            <button
              type="button"
              onClick={confirm}
              disabled={busy}
              className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {phase === "applying" ? "Aplicando…" : "Confirmar y aplicar"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
