"use client";

import { apiFetch } from "@/lib/api-fetch";
import { useEffect, useId, useState } from "react";

const STORAGE_KEY = "campaign-copilot:ai-model";

interface ModelsResponse {
  defaultModel: string;
  favorites: string[];
  models: Array<{ id: string; name: string }>;
}

/**
 * Panel opcional de análisis con IA vía OpenRouter. Solo funciona si el
 * servidor tiene OPENROUTER_API_KEY. El modelo elegido se recuerda en el
 * navegador.
 */
export default function AiAnalysisPanel({
  platform,
  accountId,
  dateFrom,
  dateTo,
  available,
}: {
  platform: "meta" | "google";
  accountId: string;
  dateFrom: string;
  dateTo: string;
  available: boolean;
}) {
  const listId = useId();
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<{ text: string; model: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [catalog, setCatalog] = useState<ModelsResponse | null>(null);

  useEffect(() => {
    if (!available) return;
    apiFetch("/api/ai-models")
      .then((r) => r.json())
      .then((data: ModelsResponse) => {
        setCatalog(data);
        setModel(localStorage.getItem(STORAGE_KEY) || data.defaultModel);
      })
      .catch(() => setModel(""));
  }, [available]);

  async function run() {
    setLoading(true);
    setError(null);
    try {
      const chosen = model.trim() || catalog?.defaultModel || "";
      if (chosen) localStorage.setItem(STORAGE_KEY, chosen);
      const res = await apiFetch("/api/ai-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, accountId, dateFrom, dateTo, model: chosen || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      setAnalysis({ text: data.analysis, model: data.model });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  const favorites = new Set(catalog?.favorites ?? []);
  const options = [
    ...(catalog?.favorites ?? []).map((id) => ({ id, name: `★ ${id}` })),
    { id: "openrouter/auto", name: "Automático (OpenRouter elige)" },
    ...(catalog?.models ?? []).filter((m) => !favorites.has(m.id)),
  ];

  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-ink">Análisis con IA</p>
          <p className="text-xs text-muted">
            {available
              ? "Genera un diagnóstico de la cuenta a partir de los KPIs del periodo. Elige cualquier modelo de OpenRouter."
              : "Opcional — configura OPENROUTER_API_KEY en .env.local para habilitarlo."}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {available && (
            <label className="text-xs font-medium text-ink-2">
              Modelo
              <input
                list={listId}
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder={catalog?.defaultModel ?? "openrouter/auto"}
                spellCheck={false}
                className="mt-1 block h-9 w-72 rounded-md border border-line bg-surface px-2.5 text-sm text-ink"
              />
              <datalist id={listId}>
                {options.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </datalist>
            </label>
          )}
          <button
            onClick={run}
            disabled={!available || loading || !accountId}
            className="h-9 rounded-md border border-accent px-3.5 text-sm font-medium text-accent transition-colors hover:bg-accent hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-accent"
          >
            {loading ? "Analizando…" : "Generar análisis"}
          </button>
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-critical">{error}</p>}
      {analysis && (
        <div className="mt-3 rounded-md bg-page p-4">
          <p className="mb-2 text-[11px] text-muted">Modelo: {analysis.model}</p>
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-ink-2">{analysis.text}</div>
        </div>
      )}
    </div>
  );
}
