"use client";

import { apiFetch } from "@/lib/api-fetch";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function MasterBudgetForm({
  currentMonthlyBudget,
  currentChatgptAdsSpend,
  chatgptAdsAuto = false,
}: {
  currentMonthlyBudget: number;
  currentChatgptAdsSpend: number;
  /** El gasto de ChatGPT Ads viene de la API: se muestra pero no se edita. */
  chatgptAdsAuto?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(String(currentMonthlyBudget || ""));
  const [chatgptAdsSpend, setChatgptAdsSpend] = useState(String(currentChatgptAdsSpend || ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const monthlyBudget = Number(value);
    const chatgptAdsAmount = chatgptAdsAuto ? currentChatgptAdsSpend : Number(chatgptAdsSpend || 0);
    if (!Number.isFinite(monthlyBudget) || monthlyBudget < 0 || !Number.isFinite(chatgptAdsAmount) || chatgptAdsAmount < 0) {
      setError("Ingresa un monto válido");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/budget-navigator/master-budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthlyBudget, chatgptAdsSpend: chatgptAdsAmount }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-medium text-ink-2">
        Presupuesto mensual (todas las plataformas)
        <input
          type="number"
          min="0"
          step="100"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="mt-1 block h-9 w-44 rounded-md border border-line bg-surface px-2.5 text-sm text-ink"
        />
      </label>
      <label className="text-xs font-medium text-ink-2">
        Gasto mensual de ChatGPT Ads{chatgptAdsAuto ? " (sincronizado)" : ""}
        <input
          type="number"
          min="0"
          step="100"
          value={chatgptAdsAuto ? currentChatgptAdsSpend.toFixed(2) : chatgptAdsSpend}
          onChange={(e) => setChatgptAdsSpend(e.target.value)}
          readOnly={chatgptAdsAuto}
          title={chatgptAdsAuto ? "Se toma automáticamente de la API de ChatGPT Ads" : undefined}
          className={`mt-1 block h-9 w-44 rounded-md border border-line px-2.5 text-sm text-ink ${
            chatgptAdsAuto ? "cursor-not-allowed bg-page text-ink-2" : "bg-surface"
          }`}
        />
      </label>
      <button
        type="submit"
        disabled={busy}
        className="h-9 rounded-md border border-line bg-page px-3 text-sm font-medium text-ink-2 hover:bg-surface hover:text-ink disabled:opacity-50"
      >
        {busy ? "Guardando..." : "Guardar"}
      </button>
      {error && <p className="text-xs text-critical">{error}</p>}
    </form>
  );
}
