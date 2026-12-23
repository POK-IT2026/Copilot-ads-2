"use client";

import { useEffect, useId, useState } from "react";
import { fmtRange, type Period } from "@/lib/period";
import { PLATFORM_INFO } from "@/lib/platforms";
import Drawer from "./Drawer";
import { Field } from "./Fields";
import Icon from "./Icon";
import { errorText, request } from "./request";

const STORAGE_KEY = "campaign-copilot:ai-model";

interface Models {
  defaultModel: string;
  favorites: string[];
  models: Array<{ id: string; name: string }>;
}

/** Diagnóstico de la cuenta con IA (OpenRouter). Solo sale si el servidor tiene la llave. */
export default function AiAnalysis({
  available,
  accounts,
  period,
}: {
  available: boolean;
  accounts: { meta: string; google: string };
  period: Period;
}) {
  const [open, setOpen] = useState(false);
  if (!available) return null;
  return (
    <>
      <button type="button" className="ms-btn" onClick={() => setOpen(true)}>
        <Icon name="spark" />
        <span className="ms-hide-2">Analizar con IA</span>
      </button>
      {open && <AnalysisDrawer accounts={accounts} period={period} onClose={() => setOpen(false)} />}
    </>
  );
}

function AnalysisDrawer({
  accounts,
  period,
  onClose,
}: {
  accounts: { meta: string; google: string };
  period: Period;
  onClose: () => void;
}) {
  const listId = useId();
  const options = (["meta", "google"] as const).filter((p) => accounts[p]);
  const [platform, setPlatform] = useState<"meta" | "google">(options[0] ?? "meta");
  const [model, setModel] = useState("");
  const [catalog, setCatalog] = useState<Models | null>(null);
  const [state, setState] = useState<{ loading?: boolean; text?: string; model?: string; error?: string }>({});

  useEffect(() => {
    request<Models>("/api/ai-models")
      .then((data) => {
        setCatalog(data);
        setModel(localStorage.getItem(STORAGE_KEY) || data.defaultModel);
      })
      .catch(() => {}); // sin catálogo se usa el modelo del servidor
  }, []);

  async function run() {
    setState({ loading: true });
    const chosen = model.trim();
    try {
      if (chosen) localStorage.setItem(STORAGE_KEY, chosen);
      const res = await request<{ analysis: string; model: string }>("/api/ai-analysis", "POST", {
        platform,
        accountId: accounts[platform],
        dateFrom: period.dateFrom,
        dateTo: period.dateTo,
        model: chosen || undefined,
      });
      setState({ text: res.analysis, model: res.model });
    } catch (err) {
      setState({ error: errorText(err) });
    }
  }

  const favorites = new Set(catalog?.favorites);
  return (
    <Drawer
      wide
      title="Analizar con IA"
      subtitle={fmtRange(period.dateFrom, period.dateTo)}
      busy={state.loading}
      onClose={onClose}
      footer={
        <button type="button" className="ms-btn p" onClick={run} disabled={state.loading || options.length === 0}>
          {state.loading ? "Analizando…" : state.text ? "Volver a analizar" : "Analizar"}
        </button>
      }
    >
      <div className="ms-tabs">
        {options.map((p) => (
          <button key={p} type="button" className={platform === p ? "on" : ""} aria-pressed={platform === p} onClick={() => setPlatform(p)}>
            {PLATFORM_INFO[p].name}
          </button>
        ))}
      </div>
      <Field label="Modelo" hint="Cualquiera de OpenRouter. Se recuerda en este navegador.">
        <div className="ms-in">
          <input list={listId} value={model} spellCheck={false} onChange={(e) => setModel(e.target.value)} />
        </div>
      </Field>
      <datalist id={listId}>
        {catalog?.favorites.map((id) => <option key={id} value={id}>Favorito</option>)}
        <option value="openrouter/auto">Automático</option>
        {catalog?.models.filter((m) => !favorites.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </datalist>
      {state.error && <p className="ms-card ms-note bad">{state.error}</p>}
      {state.text && (
        <>
          <p style={{ whiteSpace: "pre-wrap" }}>{state.text}</p>
          <p className="ms-mut">Lo escribió {state.model}. Revisa las cifras antes de tomar una decisión.</p>
        </>
      )}
    </Drawer>
  );
}
