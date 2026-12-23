"use client";

import { useEffect, useState } from "react";
import type { AlertGroup } from "@/lib/alerts";
import { PLATFORM_INFO } from "@/lib/platforms";
import type { ActionKey } from "@/lib/recommendationActionRules";
import ChangeLines from "./ChangeLines";
import Drawer from "./Drawer";
import { errorText, request, RequestError } from "./request";

export const ACTION_TEXT: Record<ActionKey, string> = {
  pause: "Pausar",
  budget_up: "Subir presupuesto 20 %",
  budget_down: "Bajar presupuesto 20 %",
};

interface Outcome {
  entityName: string;
  currentLabel: string;
  newLabel: string;
  summary: string;
  warning?: string;
}

/** Acción sobre la cuenta real: lee cómo está en vivo, enseña el cambio y espera la confirmación. */
export default function ActionDrawer({
  alert,
  action,
  onClose,
}: {
  alert: AlertGroup;
  action: AlertGroup["actions"][number];
  /** Al cerrar, quien lo abrió vuelve a leer la página. */
  onClose: () => void;
}) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [phase, setPhase] = useState<"loading" | "confirm" | "applying" | "done" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const body = { platform: alert.platform, action: action.action };
  const platform = PLATFORM_INFO[alert.platform].name;

  const fail = (err: unknown) => {
    // Cada sincronización vuelve a generar los avisos con otro número.
    const stale = err instanceof RequestError && err.status === 404;
    setError(stale ? "Los avisos se acaban de actualizar. Cierra y vuelve a abrir la alerta." : errorText(err));
    setPhase("error");
  };

  useEffect(() => {
    let live = true;
    request<Outcome>(`/api/recommendations/${action.id}/preview`, "POST", body)
      .then((o) => {
        if (!live) return;
        setOutcome(o);
        setPhase("confirm");
      })
      .catch((err) => live && fail(err));
    return () => {
      live = false;
    };
    // Solo al abrir: el cajón se monta de nuevo con cada acción.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function apply() {
    setPhase("applying");
    try {
      const done = await request<Outcome>(`/api/recommendations/${action.id}/apply`, "POST", body);
      const rest = alert.ids.filter((id) => id !== action.id);
      if (rest.length > 0) {
        await request("/api/recommendations", "PATCH", {
          platform: alert.platform,
          ids: rest,
          status: "done",
          note: `Atendida con el mismo cambio. ${done.summary}`,
        });
      }
      setOutcome(done);
      setPhase("done");
    } catch (err) {
      fail(err);
    }
  }

  return (
    <Drawer
      title={phase === "done" ? "Listo" : ACTION_TEXT[action.action]}
      subtitle={action.entity}
      platform={alert.platform}
      busy={phase === "applying"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ms-btn" onClick={onClose} disabled={phase === "applying"}>
            {phase === "done" || phase === "error" ? "Cerrar" : "Cancelar"}
          </button>
          {(phase === "confirm" || phase === "applying") && (
            <button type="button" className="ms-btn p" onClick={apply} disabled={phase === "applying"}>
              {phase === "applying" ? "Aplicando…" : "Confirmar y aplicar"}
            </button>
          )}
        </>
      }
    >
      {phase === "loading" && <p className="ms-mut">Leyendo cómo está ahora en {platform}…</p>}
      {outcome && phase !== "error" && (
        <>
          <ChangeLines
            lines={[{ label: action.action === "pause" ? "Estado" : "Presupuesto diario", from: outcome.currentLabel, to: outcome.newLabel }]}
          />
          {outcome.warning && <p className="ms-tag warn" style={{ whiteSpace: "normal", padding: "8px 12px" }}>{outcome.warning}</p>}
          <p className="ms-mut">
            {phase === "done"
              ? `El cambio ya está en ${platform} y la alerta pasó a Hechas.`
              : `Se aplica en la cuenta real de ${platform} en cuanto confirmes.`}
          </p>
        </>
      )}
      {error && <p className="ms-card ms-note bad">{error}</p>}
    </Drawer>
  );
}
