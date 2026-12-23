"use client";

import { useState } from "react";
import type { ChangeLine, EditorChanges, EditorEntity, EditorLevel, EditorPlatform } from "@/lib/editor/types";
import { fmtDay } from "@/lib/period";
import { statusLabel } from "@/lib/platforms";
import type { Line } from "./ChangeLines";
import { errorText, request } from "./request";

export type ChangePhase = "idle" | "reading" | "confirm" | "applying" | "done";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** "Activa (CAMPAIGN_PAUSED)" → "Activa (Campaña pausada)"; "2026-12-31" → "31 dic". */
const readable = (v: string) =>
  DATE.test(v) ? fmtDay(v) : v.replace(/ \(([A-Z_]+)\)$/, (_, raw: string) => (statusLabel(raw) === v.split(" (")[0] ? "" : ` (${statusLabel(raw)})`));

/**
 * Cambio en una campaña, conjunto o anuncio: se lee en vivo, se enseña qué
 * cambia y solo se aplica lo que la persona confirmó. Si alguien la movió
 * mientras tanto, el servidor no aplica nada.
 */
export function useChange(platform: EditorPlatform, level: EditorLevel, id: string) {
  const [phase, setPhase] = useState<ChangePhase>("idle");
  const [preview, setPreview] = useState<{ changes: EditorChanges; lines: ChangeLine[]; warnings: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const target = { platform, level, id };

  async function review(changes: EditorChanges) {
    setPhase("reading");
    setError(null);
    try {
      const res = await request<{ lines: ChangeLine[]; warnings: string[] }>("/api/editor/preview", "POST", { ...target, changes });
      if (res.lines.length === 0) throw new Error("Ya está así: no hay nada que cambiar.");
      setPreview({ changes, ...res });
      setPhase("confirm");
    } catch (err) {
      setError(errorText(err));
      setPhase("idle");
    }
  }

  async function apply(): Promise<EditorEntity | null> {
    if (!preview) return null;
    setPhase("applying");
    setError(null);
    try {
      const res = await request<{ entity: EditorEntity }>("/api/editor/apply", "POST", {
        ...target,
        changes: preview.changes,
        confirmed: preview.lines,
      });
      setPhase("done");
      return res.entity;
    } catch (err) {
      setError(errorText(err));
      setPhase("idle");
      return null;
    }
  }

  const lines: Line[] = (preview?.lines ?? []).map((l) => ({ label: l.label, from: readable(l.from), to: readable(l.to) }));
  return {
    phase,
    busy: phase === "reading" || phase === "applying",
    lines,
    warnings: preview?.warnings ?? [],
    error,
    setError,
    review,
    apply,
    back: () => setPhase("idle"),
  };
}
