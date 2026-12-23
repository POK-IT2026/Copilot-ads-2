"use client";

import { useState } from "react";
import type { EntityRow } from "@/lib/entities";
import { fmtMoney } from "@/lib/format";
import { Field, NumberInput, parseNumber } from "./Fields";
import { errorText, request } from "./request";

const PATH = "/api/google-ads/actions/keyword-bid";

/** Puja de una palabra clave: se lee en vivo, se revisa y se confirma antes de tocar la cuenta. */
export default function KeywordBid({ row, accountId }: { row: EntityRow; accountId: string }) {
  const [current, setCurrent] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"idle" | "loading" | "edit" | "confirm" | "saving" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const ids = { accountId, adGroupId: row.adGroupId ?? "", criterionId: row.id.split("~")[1] };
  const next = parseNumber(text);

  async function load() {
    setPhase("loading");
    setError(null);
    try {
      const { bidPesos } = await request<{ bidPesos: number }>(`${PATH}?${new URLSearchParams(ids)}`);
      setCurrent(bidPesos);
      setText(bidPesos ? String(bidPesos) : "");
      setPhase("edit");
    } catch (err) {
      setError(errorText(err));
      setPhase("idle");
    }
  }

  function review() {
    if (next === null || !(next > 0)) return setError("Escribe una puja mayor a $0.");
    if (next === current) return setError("Es la misma puja que ya tiene.");
    setError(null);
    setPhase("confirm");
  }

  async function apply() {
    setPhase("saving");
    try {
      await request(PATH, "POST", { ...ids, newBidPesos: next });
      setCurrent(next);
      setPhase("done");
    } catch (err) {
      setError(errorText(err));
      setPhase("edit");
    }
  }

  return (
    <div>
      {phase === "idle" || phase === "loading" ? (
        <button type="button" className="ms-btn" onClick={load} disabled={phase === "loading"}>
          {phase === "loading" ? "Leyendo la puja…" : "Cambiar puja"}
        </button>
      ) : phase === "done" ? (
        <p className="ms-todo">La puja quedó en {fmtMoney(current)}.</p>
      ) : phase === "edit" ? (
        <div style={{ display: "grid", gap: 10 }}>
          <Field label="Puja máxima por clic" hint={current ? `Hoy: ${fmtMoney(current)}` : "Hoy no tiene una puja propia"}>
            <NumberInput label="Puja máxima por clic" prefix="$" suffix="MXN" value={text} onChange={setText} />
          </Field>
          <button type="button" className="ms-btn p" onClick={review}>
            Revisar cambio
          </button>
        </div>
      ) : (
        <div className="ms-todo" style={{ display: "grid", gap: 10 }}>
          <p className="ms-num">
            La puja pasa de {current ? fmtMoney(current) : "sin puja propia"} a <b>{fmtMoney(next)}</b>. Se aplica en la cuenta real de Google Ads.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="ms-btn" disabled={phase === "saving"} onClick={() => setPhase("edit")}>
              Volver
            </button>
            <button type="button" className="ms-btn p" disabled={phase === "saving"} onClick={apply}>
              {phase === "saving" ? "Aplicando…" : "Confirmar y aplicar"}
            </button>
          </div>
        </div>
      )}
      {error && <p style={{ color: "var(--ms-rot)", fontSize: 12, marginTop: 6 }}>{error}</p>}
    </div>
  );
}
