/** Última sincronización de cada plataforma, para la pastilla del encabezado. */
import { getLastChatgptSync } from "./chatgpt/queries";
import { getDb } from "./db";
import { chatgptAdsConfigured, getGoogleAccounts, getMetaAccounts } from "./env";
import { googleAdsConnected, googleOAuthReady } from "./google/oauth";
import { getLastMetaSync } from "./meta/queries";
import { fmtTime, parseDbTime } from "./period";
import type { PlatformKey } from "./platforms";

export interface SyncStatus {
  platform: PlatformKey;
  connected: boolean;
  accountId: string;
  /** Hora de Monterrey, ya lista para mostrarse. */
  at: string;
  time: number;
  /** La automática corre cada hora: con más de dos horas ya está atrasada. */
  late: boolean;
  error: string | null;
  /** Google con credenciales pero sin la autorización de la cuenta. */
  canConnect: boolean;
}

const LATE_MS = 2 * 60 * 60 * 1000;

function status(platform: PlatformKey, connected: boolean, accountId: string, at: string | null, error: string | null): SyncStatus {
  const date = parseDbTime(at);
  return {
    platform,
    connected,
    accountId,
    at: fmtTime(date),
    time: date?.getTime() ?? 0,
    late: connected && (!date || Date.now() - date.getTime() > LATE_MS),
    error: connected ? error : null,
    canConnect: platform === "google" && !connected && googleOAuthReady(),
  };
}

export function getSyncStatus(): SyncStatus[] {
  const meta = getMetaAccounts()[0] ?? "";
  const google = getGoogleAccounts()[0] ?? "";
  const metaRun = meta ? getLastMetaSync(meta) : undefined;
  const googleAt = google
    ? (getDb().prepare(`SELECT MAX(synced_at) at FROM google_ads_campaign_daily WHERE account_id = ?`).get(google) as {
        at: string | null;
      }).at
    : null;
  const gpt = chatgptAdsConfigured() ? getLastChatgptSync() : undefined;
  return [
    status("meta", Boolean(meta), meta, metaRun?.finished_at ?? metaRun?.started_at ?? null, metaRun?.status === "error" ? metaRun.error : null),
    status("google", googleAdsConnected() && Boolean(google), google, googleAt, null),
    status("chatgpt", chatgptAdsConfigured(), "", gpt?.finished_at ?? gpt?.started_at ?? null, gpt?.status === "error" ? gpt.error : null),
  ];
}
