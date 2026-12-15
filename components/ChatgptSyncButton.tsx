"use client";

import { apiFetch } from "@/lib/api-fetch";
import { useState } from "react";

export default function ChatgptSyncButton({
  dateFrom,
  dateTo,
}: {
  dateFrom: string;
  dateTo: string;
}) {
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  async function sync() {
    if (syncing) return;
    setSyncing(true);
    setMessage(null);
    setError(false);
    try {
      const res = await apiFetch("/api/chatgpt-ads/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateFrom, dateTo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `Error ${res.status}`);
      setMessage(`ChatGPT Ads sincronizado: ${data.campaigns} campañas, ${data.rows} filas`);
      window.location.reload();
    } catch (err) {
      setError(true);
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={sync}
        disabled={syncing}
        className="h-9 rounded-md bg-accent px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {syncing ? "Sincronizando..." : "Sincronizar ChatGPT Ads"}
      </button>
      {message && (
        <p className={`max-w-xl truncate text-xs ${error ? "text-critical" : "text-good-ink"}`}>
          {message}
        </p>
      )}
    </div>
  );
}
