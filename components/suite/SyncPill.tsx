"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { BASE_PATH } from "@/lib/api-fetch";
import { fmtRange, resolvePeriod } from "@/lib/period";
import { PLATFORM_INFO } from "@/lib/platforms";
import type { SyncStatus } from "@/lib/syncStatus";
import Icon from "./Icon";
import PlatformChip from "./PlatformChip";
import Popover from "./Popover";
import { errorText, request } from "./request";
import { useNavigate } from "./useNavigate";

type Step = "running" | "ok" | string;

/**
 * Pastilla de sincronización: a qué hora se leyó cada plataforma y un solo
 * botón para actualizarlas. Antes había un botón distinto por plataforma y
 * la hora salía en UTC.
 */
export default function SyncPill({ status }: { status: SyncStatus[] }) {
  const params = useSearchParams();
  const { refresh } = useNavigate();
  const [steps, setSteps] = useState<Record<string, Step>>({});
  const running = Object.values(steps).includes("running");
  const connected = status.filter((s) => s.connected);
  const failed = connected.some((s) => s.error);
  const late = connected.some((s) => s.late);
  const oldest = connected.reduce<SyncStatus | null>((a, s) => (!a || s.time < a.time ? s : a), null);
  const range = resolvePeriod(Object.fromEntries(params.entries()));

  async function updateAll() {
    const body = { dateFrom: range.dateFrom, dateTo: range.dateTo };
    setSteps(Object.fromEntries(connected.map((s) => [s.platform, "running"])));
    await Promise.all(
      connected.map(async (s) => {
        let result: Step = "ok";
        try {
          if (s.platform === "meta") {
            await request("/api/meta-ads/sync", "POST", { ...body, accountId: s.accountId, includePrevious: true });
          } else if (s.platform === "google") {
            await request("/api/google-ads/sync", "POST", { ...body, accountId: s.accountId });
          } else {
            await request("/api/chatgpt-ads/sync", "POST", body);
          }
        } catch (err) {
          result = errorText(err);
        }
        setSteps((prev) => ({ ...prev, [s.platform]: result }));
      })
    );
    refresh();
  }

  const label = running
    ? "Actualizando…"
    : !oldest
      ? "Sin conexiones"
      : failed
        ? "Sincronización · con error"
        : late
          ? "Sincronización · atrasada"
          : `Sincronización · ${oldest.at}`;

  return (
    <Popover className={`ms-pill ms-num ${failed ? "bad" : late || !oldest ? "warn" : ""}`} label={label} caret={false} title="Se actualiza sola cada hora">
      {() => (
        <div style={{ width: 330, maxWidth: "80vw", padding: 6, display: "grid", gap: 10, fontWeight: 400 }}>
          {status.map((s) => {
            const step = steps[s.platform];
            const problem = step && step !== "running" && step !== "ok" ? step : s.error;
            return (
              <div key={s.platform} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <PlatformChip platform={s.platform} />
                <div style={{ minWidth: 0, flex: 1, whiteSpace: "normal" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                    <b style={{ fontWeight: 600 }}>{PLATFORM_INFO[s.platform].name}</b>
                    <span className="ms-mut ms-num">
                      {step === "running" ? "Actualizando…" : s.connected ? s.at : s.canConnect ? "" : "Sin conectar"}
                    </span>
                  </div>
                  {s.canConnect && (
                    // <a> y no <Link>: es una ruta de API que manda a Google.
                    <a className="ms-link" href={`${BASE_PATH}/api/google-ads/oauth/start`}>
                      Conectar Google Ads
                    </a>
                  )}
                  {problem && <p style={{ color: "var(--ms-rot)", fontSize: 12, overflowWrap: "anywhere" }}>{problem}</p>}
                  {s.platform === "google" && s.connected && <GoogleCheck accountId={s.accountId} />}
                </div>
              </div>
            );
          })}
          <button type="button" className="ms-btn p" disabled={running || connected.length === 0} onClick={updateAll}>
            <Icon name="sync" />
            {running ? "Actualizando…" : "Actualizar todo"}
          </button>
          <p className="ms-mut" style={{ fontSize: 12, whiteSpace: "normal" }}>
            Vuelve a leer {fmtRange(range.dateFrom, range.dateTo)}. Se actualiza sola cada hora con los últimos 30 días.
          </p>
        </div>
      )}
    </Popover>
  );
}

interface CheckStep {
  key: string;
  label: string;
  status: "ok" | "error" | "pending";
  detail: string;
}

function GoogleCheck({ accountId }: { accountId: string }) {
  const [state, setState] = useState<"idle" | "running" | CheckStep[] | string>("idle");

  async function run() {
    setState("running");
    try {
      const res = await request<{ steps: CheckStep[] }>(`/api/google-ads/diagnostics?accountId=${encodeURIComponent(accountId)}`);
      setState(res.steps);
    } catch (err) {
      setState(errorText(err));
    }
  }

  if (Array.isArray(state)) {
    return (
      <ul style={{ fontSize: 12, display: "grid", gap: 3, marginTop: 4 }}>
        {state.map((s) => (
          <li key={s.key} title={s.detail}>
            <span className={`ms-st ${s.status === "ok" ? "on" : ""}`}>{s.label}</span>
            {s.status === "error" && <span style={{ color: "var(--ms-rot)" }}> {s.detail}</span>}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <>
      <button type="button" className="ms-link" onClick={run} disabled={state === "running"}>
        {state === "running" ? "Probando…" : "Probar conexión"}
      </button>
      {state !== "idle" && state !== "running" && <p style={{ color: "var(--ms-rot)", fontSize: 12 }}>{state}</p>}
    </>
  );
}
