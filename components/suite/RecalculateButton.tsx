"use client";

import { useState } from "react";
import Icon from "./Icon";
import { errorText, request } from "./request";
import { useNavigate } from "./useNavigate";

export default function RecalculateButton({ at }: { at: string }) {
  const { refresh } = useNavigate();
  const [state, setState] = useState<"idle" | "busy" | string>("idle");

  async function run() {
    setState("busy");
    try {
      await request("/api/budget-navigator/recalculate", "POST");
      setState("idle");
      refresh();
    } catch (err) {
      setState(errorText(err));
    }
  }

  const failed = state !== "idle" && state !== "busy";
  return (
    <button type="button" className={`ms-btn ${failed ? "r" : ""}`} disabled={state === "busy"} onClick={run} title={failed ? state : `Calculado a las ${at}. Lee otra vez el presupuesto de cada campaña.`}>
      <Icon name="sync" />
      <span className="ms-hide-2">{state === "busy" ? "Recalculando…" : failed ? "No se pudo · Reintentar" : "Recalcular"}</span>
    </button>
  );
}
