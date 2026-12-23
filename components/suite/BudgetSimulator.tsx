"use client";

import { useEffect, useRef, useState } from "react";
import type { BudgetView, SimCampaign } from "@/lib/budgetNavigator/view";
import type { EditorEntity } from "@/lib/editor/types";
import { fmtInt, fmtMoney, fmtPesos } from "@/lib/format";
import { PLATFORM_INFO } from "@/lib/platforms";
import ChangeReview from "./ChangeReview";
import Drawer from "./Drawer";
import FitList from "./FitList";
import Icon from "./Icon";
import { errorText, request } from "./request";
import { useChange } from "./useChange";
import { useNavigate } from "./useNavigate";

const RESULT: Record<SimCampaign["category"], { many: string; one: string }> = {
  leads: { many: "Contactos", one: "contacto" },
  sales: { many: "Conversiones", one: "conversión" },
  traffic: { many: "Clics", one: "clic" },
  awareness: { many: "Contactos", one: "contacto" },
};
const signed = (n: number, text: string) => `${n < 0 ? "−" : "+"}${text}`;

/** Prueba un cambio antes de aplicarlo: de una campaña o de todo el presupuesto. */
export default function BudgetSimulator({ view }: { view: BudgetView }) {
  const [mode, setMode] = useState<"one" | "all">("one");
  const [key, setKey] = useState(view.campaigns[0]?.key ?? "");
  const [step, setStep] = useState(20);
  const [applying, setApplying] = useState(false);
  const campaign = view.campaigns.find((c) => c.key === key) ?? view.campaigns[0];
  const factor = 1 + step / 100;

  if (!campaign) {
    return (
      <section className="ms-card">
        <div className="ms-empty">
          <b>Sin campañas activas para simular</b>
          <p>El simulador usa el gasto de los últimos 14 días de cada campaña encendida.</p>
        </div>
      </section>
    );
  }

  const result = RESULT[campaign.category];
  const cost = campaign.dailyResults > 0 ? campaign.dailySpend / campaign.dailyResults : null;
  const extra = campaign.dailySpend * 30 * (factor - 1);

  const plan = view.plan.find((p) => p.step === step);
  const base = view.plan.find((p) => p.step === 0);
  const contacts = (targets: Record<string, number>) =>
    view.campaigns
      .filter((c) => c.category !== "traffic" && c.dailySpend > 0)
      .reduce((a, c) => a + (targets[c.key] ?? 0) * (c.dailyResults / c.dailySpend) * 30, 0);

  const figures: Array<[string, string, string]> =
    mode === "one"
      ? [
          ["Gasto al día", fmtPesos(campaign.dailySpend * factor), `hoy ${fmtPesos(campaign.dailySpend)}`],
          [`${result.many} al mes`, fmtInt(campaign.dailyResults * 30 * factor), `hoy ${fmtInt(campaign.dailyResults * 30)}`],
          [
            "Diferencia en el mes",
            signed(extra, fmtPesos(Math.abs(extra))),
            cost === null
              ? `todavía no trae ${result.many.toLowerCase()}`
              : `${signed(step, fmtInt(Math.abs(campaign.dailyResults * 30 * (factor - 1))))} a ${fmtMoney(cost)} por ${result.one}`,
          ],
        ]
      : plan && base
        ? [
            ["Presupuesto al día", fmtPesos(plan.total), `con el del mes, ${fmtPesos(base.total)}`],
            ["Contactos al mes", fmtInt(contacts(plan.targets)), `con el del mes, ${fmtInt(contacts(base.targets))}`],
            [
              "Diferencia en el mes",
              signed(step, fmtPesos(Math.abs(plan.total - base.total) * 30)),
              `${signed(step, fmtInt(Math.abs(contacts(plan.targets) - contacts(base.targets))))} contactos`,
            ],
          ]
        : [];

  const bars = view.campaigns
    .map((c) => ({
      key: c.key,
      name: c.name,
      on: mode === "one" && c.key === campaign.key,
      value: mode === "one" ? c.dailySpend * (c.key === campaign.key ? factor : 1) : plan?.targets[c.key] ?? 0,
    }))
    .sort((a, b) => b.value - a.value);
  const top = Math.max(1, ...bars.map((b) => b.value));

  return (
    <section className="ms-card ms-col" style={{ flex: 1, minHeight: 176 }}>
      <div className="ms-ct">
        <h2>Simulador</h2>
        <p className="ms-hide-1">
          {mode === "one" ? "Prueba un cambio antes de aplicarlo. Supone que el costo se mantiene." : "Reparte el presupuesto del mes según lo que rinde cada campaña."}
        </p>
        {view.plan.length > 0 && (
          <div className="ms-ct-x">
            <div className="ms-tabs">
              <button type="button" className={mode === "one" ? "on" : ""} aria-pressed={mode === "one"} onClick={() => setMode("one")}>
                Una campaña
              </button>
              <button type="button" className={mode === "all" ? "on" : ""} aria-pressed={mode === "all"} onClick={() => setMode("all")}>
                Todo el presupuesto
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="ms-sim">
        <div className="ms-sim-l">
          {mode === "one" && (
            <label className="ms-field">
              <span>Campaña</span>
              <div className="ms-in">
                <select value={campaign.key} onChange={(e) => setKey(e.target.value)}>
                  {view.campaigns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name} · {PLATFORM_INFO[c.platform].short}
                    </option>
                  ))}
                </select>
                <Icon name="down" size={13} />
              </div>
            </label>
          )}
          <label className="ms-field">
            <span>
              Cambio de presupuesto
              <b className="ms-num">{step === 0 ? "Sin cambio" : `${signed(step, String(Math.abs(step)))} %`}</b>
            </span>
            <input type="range" className="ms-range" min={-50} max={100} step={5} value={step} onChange={(e) => setStep(Number(e.target.value))} />
            <small style={{ display: "flex", justifyContent: "space-between" }} className="ms-num">
              <span>−50 %</span>
              <span>+100 %</span>
            </small>
          </label>
          {mode === "one" ? (
            campaign.budget === null ? (
              <p className="ms-mut">Su presupuesto no está en la campaña: se cambia en sus conjuntos, desde el editor.</p>
            ) : (
              <button type="button" className="ms-btn p" disabled={step === 0} onClick={() => setApplying(true)}>
                Aplicar este cambio
              </button>
            )
          ) : (
            <p className="ms-mut">Es una guía para repartir: no cambia nada en las cuentas.</p>
          )}
        </div>
        <div className="ms-sim-r">
          <div className="ms-res ms-num">
            {figures.map(([label, value, note]) => (
              <div key={label}>
                <span>{label}</span>
                <b>{value}</b>
                <small title={note}>{note}</small>
              </div>
            ))}
          </div>
          <FitList className="ms-hb ms-num">
            {bars.map((b) => (
              <div key={b.key} className={b.on ? "on" : ""}>
                <span className="ms-ell" title={b.name}>
                  {b.name}
                </span>
                <u>
                  <i style={{ width: `${(b.value / top) * 100}%` }} />
                </u>
                <em>{b.value > 0 ? fmtPesos(b.value) : "—"}</em>
              </div>
            ))}
          </FitList>
        </div>
      </div>
      {applying && (
        <ApplyDrawer campaign={campaign} factor={factor} onClose={() => setApplying(false)} />
      )}
    </section>
  );
}

function ApplyDrawer({ campaign, factor, onClose }: { campaign: SimCampaign; factor: number; onClose: () => void }) {
  const { refresh } = useNavigate();
  const change = useChange(campaign.platform, "campaign", campaign.id);
  const [failed, setFailed] = useState<string | null>(null);
  const started = useRef(false);

  // El porcentaje se aplica sobre el presupuesto de este momento, no sobre el del último cálculo.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    request<{ entity: EditorEntity }>("/api/editor/preview", "POST", {
      platform: campaign.platform,
      level: "campaign",
      id: campaign.id,
      changes: {},
    })
      .then(({ entity }) => {
        if (entity.dailyBudget === null) throw new Error(entity.budgetNote ?? "Su presupuesto no se maneja en la campaña.");
        return change.review({ dailyBudget: Math.round(entity.dailyBudget * factor * 100) / 100 });
      })
      .catch((err) => setFailed(errorText(err)));
  });

  const ready = change.phase === "confirm" || change.phase === "applying" || change.phase === "done";
  const error = failed ?? change.error;
  return (
    <Drawer
      title={change.phase === "done" ? "Listo" : "Cambiar presupuesto"}
      subtitle={campaign.name}
      platform={campaign.platform}
      busy={change.phase === "applying"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ms-btn" disabled={change.phase === "applying"} onClick={onClose}>
            {change.phase === "done" || error ? "Cerrar" : "Cancelar"}
          </button>
          {(change.phase === "confirm" || change.phase === "applying") && (
            <button
              type="button"
              className="ms-btn p"
              disabled={change.busy}
              onClick={async () => {
                if (await change.apply()) refresh();
              }}
            >
              {change.phase === "applying" ? "Aplicando…" : "Confirmar y aplicar"}
            </button>
          )}
        </>
      }
    >
      {ready && <ChangeReview change={change} platform={campaign.platform} />}
      {!ready && !error && <p className="ms-mut">Leyendo cómo está ahora en {PLATFORM_INFO[campaign.platform].name}…</p>}
      {error && <p className="ms-card ms-note bad">{error}</p>}
    </Drawer>
  );
}
