"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { AlertGroup } from "@/lib/alerts";
import type { BudgetView } from "@/lib/budgetNavigator/view";
import { fmtDecimal, fmtMoney, fmtPct, fmtPesos } from "@/lib/format";
import { fmtDay } from "@/lib/period";
import { PLATFORM_INFO } from "@/lib/platforms";
import ActionDrawer from "./ActionDrawer";
import BudgetSimulator from "./BudgetSimulator";
import { Field, NumberInput, parseNumber } from "./Fields";
import FitList from "./FitList";
import { errorText, request } from "./request";
import { useNavigate } from "./useNavigate";

export default function BudgetBoard({ view, moves, moveTotal }: { view: BudgetView; moves: AlertGroup[]; moveTotal: number }) {
  return (
    <>
      <Month view={view} />
      <div className="ms-row c2" style={{ flex: "none" }}>
        <Goals view={view} />
        <Moves moves={moves} total={moveTotal} />
      </div>
      <BudgetSimulator view={view} />
    </>
  );
}

function Month({ view }: { view: BudgetView }) {
  const { refresh } = useNavigate();
  const [budget, setBudget] = useState(view.budget ? String(view.budget) : "");
  const [chatgpt, setChatgpt] = useState(view.chatgptSpend ? String(view.chatgptSpend) : "");
  const [state, setState] = useState<{ busy?: boolean; error?: string; saved?: boolean }>({});
  const next = parseNumber(budget);
  const manual = view.chatgptAuto ? view.chatgptSpend : parseNumber(chatgpt) ?? 0;
  const dirty = (next ?? 0) !== view.budget || (!view.chatgptAuto && manual !== view.chatgptSpend);
  const left = view.budget - view.consumed;
  const over = view.projected - view.budget;
  const width = (n: number) => `${Math.min(100, Math.max(0, (n / view.budget) * 100))}%`;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (next === null || !(next >= 0) || !(manual >= 0)) return setState({ error: "Escribe un monto válido." });
    setState({ busy: true });
    try {
      await request("/api/budget-navigator/master-budget", "POST", { monthlyBudget: next, chatgptAdsSpend: manual });
      setState({ saved: true });
      refresh();
    } catch (err) {
      setState({ error: errorText(err) });
    }
  }

  return (
    <section className="ms-card ms-month">
      <div className="ms-month-l">
        <div className="ms-figs ms-num">
          <div>
            <span>Consumido</span>
            <b title={fmtMoney(view.consumed)}>{fmtPesos(view.consumed)}</b>
            <small>{view.budget > 0 ? `${fmtPct((view.consumed / view.budget) * 100, 0)} del presupuesto` : "sin presupuesto definido"}</small>
          </div>
          {view.budget > 0 && (
            <div>
              <span>{left >= 0 ? "Disponible" : "Pasado"}</span>
              <b style={left < 0 ? { color: "var(--ms-rot)" } : undefined}>{fmtPesos(Math.abs(left))}</b>
              <small>{view.daysLeft === 0 ? "último día del mes" : view.daysLeft === 1 ? "queda 1 día" : `quedan ${view.daysLeft} días`}</small>
            </div>
          )}
          <div>
            <span>Ritmo diario</span>
            <b>{fmtPesos(view.runRate)}</b>
            <small>últimos 7 días</small>
          </div>
          {view.budget > 0 && view.daysLeft > 0 && left > 0 && (
            <div className="ms-hide-1">
              <span>Para usarlo todo</span>
              <b>{fmtPesos(left / view.daysLeft)}</b>
              <small>al día</small>
            </div>
          )}
          <div>
            <span>Cierre estimado</span>
            <b style={{ color: view.budget > 0 ? (over > 0 ? "var(--ms-rot)" : "var(--ms-azd)") : undefined }}>{fmtPesos(view.projected)}</b>
            <small>{view.budget > 0 ? (over > 0 ? `${fmtPesos(over)} de más` : `sobrarían ${fmtPesos(-over)}`) : view.daysLeft === 0 ? "último día del mes" : view.daysLeft === 1 ? "queda 1 día" : `quedan ${view.daysLeft} días`}</small>
          </div>
          {view.lastMonth && (
            <div className={view.budget > 0 ? "ms-hide-1" : undefined} title={view.chatgptAuto || !view.chatgptSpend ? undefined : "Sin ChatGPT Ads: su gasto se captura a mano"}>
              <span>
                {view.lastMonth.name}, al día {view.lastMonth.day}
              </span>
              <b>{fmtPesos(view.lastMonth.toDay)}</b>
              <small>cerró en {fmtPesos(view.lastMonth.total)}</small>
            </div>
          )}
        </div>
        {view.budget > 0 ? (
          <div className="ms-bar">
            <div className="ms-bar-in">
              {view.byPlatform.map((p) => (
                <i key={p.platform} style={{ width: width(p.spend), background: PLATFORM_INFO[p.platform].color }} title={`${PLATFORM_INFO[p.platform].name}: ${fmtPesos(p.spend)}`} />
              ))}
              <i className="ms-rayas" style={{ width: width(Math.min(view.projected, view.budget) - view.consumed) }} />
            </div>
            <div className="ms-bar-mk" style={{ left: `${view.elapsed * 100}%` }}>
              <span className="ms-num" style={view.elapsed > 0.82 ? { left: "auto", right: 0, transform: "none" } : view.elapsed < 0.15 ? { left: 0, transform: "none" } : undefined}>
                Hoy debería ir en {fmtPesos(view.expected)}
              </span>
            </div>
          </div>
        ) : (
          <Days view={view} />
        )}
        <div className="ms-keys ms-num">
          {!view.budget && <span className="ms-hide-1">Gasto por día</span>}
          {view.byPlatform.map((p) => (
            <span className="ms-key" key={p.platform}>
              <i style={{ background: PLATFORM_INFO[p.platform].color }} />
              {PLATFORM_INFO[p.platform].short} <b>{fmtPesos(p.spend)}</b>
            </span>
          ))}
          <span className="ms-key">
            <i className="ms-rayas" />
            Lo que falta al ritmo actual <b>{fmtPesos(view.projected - view.consumed)}</b>
          </span>
        </div>
      </div>
      <form className="ms-month-f" onSubmit={save}>
        <Field label="Presupuesto del mes" hint={view.chatgptAuto ? "Todas las plataformas. ChatGPT Ads se suma solo." : "Todas las plataformas"}>
          <NumberInput label="Presupuesto del mes" prefix="$" suffix="MXN" value={budget} placeholder="Sin definir" onChange={(v) => { setBudget(v); setState({}); }} />
        </Field>
        {!view.chatgptAuto && (
          <Field label="Gasto de ChatGPT Ads en el mes">
            <NumberInput label="Gasto de ChatGPT Ads en el mes" prefix="$" suffix="MXN" value={chatgpt} placeholder="0" onChange={(v) => { setChatgpt(v); setState({}); }} />
          </Field>
        )}
        <button className="ms-btn p" disabled={state.busy || !dirty}>
          {state.busy ? "Guardando…" : state.saved && !dirty ? "Guardado" : "Guardar presupuesto"}
        </button>
        {state.error && <p style={{ color: "var(--ms-rot)", fontSize: 12 }}>{state.error}</p>}
      </form>
    </section>
  );
}

/** Sin presupuesto no hay barra contra qué medir: en su lugar, el gasto de cada día y lo que falta al ritmo actual. */
function Days({ view }: { view: BudgetView }) {
  const max = Math.max(1, view.runRate, ...view.days.map((d) => d.total));
  const peak = view.days.findIndex((d) => d.total === max);
  const height = (n: number) => `${(n / max) * 100}%`;
  return (
    <div className="ms-days ms-num">
      {view.days.map((d, i) => {
        const pending = d.date > view.month;
        return (
          <div key={d.date} className={d.date === view.month ? "on" : undefined}>
            <div className="ms-days-b">
              {i === peak && <b>{fmtPesos(d.total)}</b>}
              {pending ? (
                <i className="ms-rayas" style={{ height: height(view.runRate) }} />
              ) : (
                d.spend.map((p) => <i key={p.platform} style={{ height: height(p.spend), background: PLATFORM_INFO[p.platform].color }} />)
              )}
            </div>
            <small>{i + 1}</small>
            <em>
              <strong>
                {fmtDay(d.date)} · {fmtPesos(pending ? view.runRate : d.total)}
              </strong>
              {pending ? "Al ritmo actual" : d.spend.map((p) => `${PLATFORM_INFO[p.platform].short} ${fmtPesos(p.spend)}`).join(" · ") || "Sin gasto"}
            </em>
          </div>
        );
      })}
    </div>
  );
}

type GoalKey = "roas" | "cpl" | "volume" | "cpc";

function Goals({ view }: { view: BudgetView }) {
  const { refresh } = useNavigate();
  const { goals, today } = view;
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  const saved: Record<GoalKey, string> = {
    roas: text(goals.sales?.roasTarget),
    cpl: text(goals.leads?.cpaTarget),
    volume: text(goals.leads?.kpiCountTarget),
    cpc: text(goals.traffic?.cpaTarget),
  };
  const [values, setValues] = useState(saved);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const set = (key: GoalKey) => (v: string) => {
    setValues((x) => ({ ...x, [key]: v }));
    setState({});
  };
  const changed = (key: GoalKey) => parseNumber(values[key]) !== parseNumber(saved[key]);
  const dirty = (Object.keys(values) as GoalKey[]).some(changed);

  async function save() {
    const n = Object.fromEntries((Object.keys(values) as GoalKey[]).map((k) => [k, parseNumber(values[k])])) as Record<GoalKey, number | null>;
    if (Object.values(n).some((v) => v !== null && !(v >= 0))) return setState({ error: "Hay una meta que no es un número." });
    setState({ busy: true });
    try {
      const path = "/api/budget-navigator/goals";
      if (changed("roas")) await request(path, "POST", { category: "sales", roasTarget: n.roas });
      if (changed("cpl") || changed("volume")) await request(path, "POST", { category: "leads", cpaTarget: n.cpl, kpiCountTarget: n.volume });
      if (changed("cpc")) await request(path, "POST", { category: "traffic", cpaTarget: n.cpc });
      setState({});
      refresh();
    } catch (err) {
      setState({ error: errorText(err) });
    }
  }

  const status = (value: number | null, goal: string, higherIsBetter = false) => {
    const target = parseNumber(goal);
    if (value === null || !target) return null;
    const ok = higherIsBetter ? value >= target : value <= target;
    return <span className={`ms-tag ${ok ? "good" : "bad"}`}>{ok ? "Cumple" : "Fuera de meta"}</span>;
  };

  return (
    <section className="ms-card ms-col">
      <div className="ms-ct">
        <h2>Metas</h2>
        <p>{state.error ? <span style={{ color: "var(--ms-rot)" }}>{state.error}</span> : "Vacía = se usa el promedio de la cuenta"}</p>
        <div className="ms-ct-x">
          <button type="button" className="ms-btn s p" disabled={!dirty || state.busy} onClick={save}>
            {state.busy ? "Guardando…" : "Guardar metas"}
          </button>
        </div>
      </div>
      <div className="ms-goal">
        <b>Ventas</b>
        <NumberInput label="Retorno sobre el gasto" suffix="×" placeholder="Retorno" value={values.roas} onChange={set("roas")} />
        <span className="ms-ell">Por cada peso</span>
        <span className="ms-num" style={{ textAlign: "right" }}>
          {today.roas === null ? "Sin valor" : `Hoy ${fmtDecimal(today.roas)}×`} {status(today.roas, values.roas, true)}
        </span>
      </div>
      <div className="ms-goal">
        <b>Contactos</b>
        <NumberInput label="Costo por contacto" prefix="$" placeholder="Costo c/u" value={values.cpl} onChange={set("cpl")} />
        <NumberInput label="Contactos al mes" suffix="al mes" placeholder="Cuántos" value={values.volume} onChange={set("volume")} />
        <span className="ms-num" style={{ textAlign: "right" }}>
          {today.cpl === null ? "Sin dato" : `Hoy ${fmtMoney(today.cpl)}`} {status(today.cpl, values.cpl)}
        </span>
      </div>
      <div className="ms-goal">
        <b>Tráfico</b>
        <NumberInput label="Costo por clic" prefix="$" placeholder="Costo por clic" value={values.cpc} onChange={set("cpc")} />
        <span className="ms-ell">Clics al sitio</span>
        <span className="ms-num" style={{ textAlign: "right" }}>
          {today.cpc === null ? "Sin dato" : `Hoy ${fmtMoney(today.cpc)}`} {status(today.cpc, values.cpc)}
        </span>
      </div>
    </section>
  );
}

function Moves({ moves, total }: { moves: AlertGroup[]; total: number }) {
  const { refresh } = useNavigate();
  const [open, setOpen] = useState<AlertGroup | null>(null);
  const budgetAction = (g: AlertGroup) => g.actions.find((a) => a.action !== "pause")!;
  return (
    <section className="ms-card ms-col">
      <div className="ms-ct">
        <h2>Qué conviene mover</h2>
        <p>Según lo que cuesta cada contacto</p>
        {total > moves.length && (
          <div className="ms-ct-x">
            <Link className="ms-link" href="/alertas">
              Ver las {total}
            </Link>
          </div>
        )}
      </div>
      {moves.length === 0 ? (
        <p className="ms-note ms-mut">Por ahora no conviene mover el presupuesto de ninguna campaña.</p>
      ) : (
        <FitList>
          {moves.map((g) => {
            const up = budgetAction(g).action === "budget_up";
            return (
              <div className="ms-li" key={g.key}>
                <span className={`ms-tag ${up ? "good" : "bad"}`} style={{ width: 52 }}>
                  {up ? "Subir" : "Bajar"}
                </span>
                <div className="ms-li-t">
                  <b title={g.name}>{g.name}</b>
                  <p title={g.detail}>{g.detail}</p>
                </div>
                <button type="button" className="ms-btn s ms-num" onClick={() => setOpen(g)} aria-label={`${up ? "Subir" : "Bajar"} 20 % el presupuesto de ${g.name}`}>
                  {up ? "+" : "−"}20 %
                </button>
              </div>
            );
          })}
        </FitList>
      )}
      {open && (
        <ActionDrawer
          alert={open}
          action={budgetAction(open)}
          onClose={() => {
            setOpen(null);
            refresh();
          }}
        />
      )}
    </section>
  );
}
