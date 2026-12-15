/**
 * Cliente mínimo (solo lectura) de la Advertiser API de ChatGPT Ads.
 *
 * Docs: https://learn.chatgpt.com/ads/reporting
 *  - Base: https://api.ads.openai.com/v1
 *  - Auth: Authorization: Bearer $OPENAI_ADS_API_KEY
 *  - Cada key está ligada a UNA cuenta publicitaria, así que no hace falta
 *    configurar el ID de cuenta: se obtiene con GET /ad_account.
 *
 * La key de Ads Manager tiene acceso completo (también escritura). Las
 * escrituras (chatgptPost) solo las usa el editor de campañas, siempre
 * después de una vista previa confirmada por el usuario.
 *
 * Reintenta 429 y 5xx con backoff exponencial (respeta Retry-After).
 */

const API_BASE = "https://api.ads.openai.com/v1";
const MAX_RETRIES = 5;
const PAGE_LIMIT = 2000; // máximo permitido por la API

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type ParamValue = string | number | string[];

function apiKey(): string {
  const key = process.env.OPENAI_ADS_API_KEY?.trim();
  if (!key) {
    throw new Error("OPENAI_ADS_API_KEY no está configurado en las variables de entorno");
  }
  return key;
}

function errorMessage(body: unknown): string {
  if (body && typeof body === "object") {
    const b = body as { error?: { message?: string } | string; message?: string };
    if (typeof b.error === "string") return b.error;
    if (b.error?.message) return b.error.message;
    if (b.message) return b.message;
  }
  return "error desconocido";
}

export async function chatgptGet<T = Record<string, unknown>>(
  pathname: string,
  params: Record<string, ParamValue | undefined> = {}
): Promise<T> {
  const url = new URL(`${API_BASE}${pathname}`);
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      // La API espera arrays como claves repetidas: fields[]=a&fields[]=b
      for (const item of v) url.searchParams.append(`${k}[]`, item);
    } else {
      url.searchParams.set(k, String(v));
    }
  }

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url.toString(), {
      cache: "no-store",
      headers: { Authorization: `Bearer ${apiKey()}`, Accept: "application/json" },
    });
    const body = await res.json().catch(() => null);
    if (res.ok) return body as T;

    const retryable = res.status === 429 || res.status >= 500;
    if (attempt < MAX_RETRIES && retryable) {
      const retryAfter = Number(res.headers.get("retry-after"));
      const backoff =
        (Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(60_000, retryAfter * 1000)
          : Math.min(60_000, 1000 * 2 ** attempt)) + Math.random() * 500;
      await sleep(backoff);
      continue;
    }
    throw new Error(`ChatGPT Ads API ${res.status}: ${errorMessage(body)}`);
  }
}

/**
 * POST de escritura (actualizar campaña, grupo o anuncio). NO se reintenta
 * en 5xx: una escritura que falló a medias no debe repetirse a ciegas. Solo
 * se reintenta 429, donde la API garantiza que no se aplicó nada.
 */
export async function chatgptPost<T = Record<string, unknown>>(
  pathname: string,
  body: Record<string, unknown>
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API_BASE}${pathname}`, {
      method: "POST",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return data as T;
    if (res.status === 429 && attempt < 3) {
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * 2 ** attempt);
      continue;
    }
    throw new Error(`ChatGPT Ads API ${res.status}: ${errorMessage(data)}`);
  }
}

/** GET paginado de listas (/campaigns, /ad_groups, /ads): máximo 500 por página. */
export async function chatgptListAll(
  pathname: string,
  params: Record<string, ParamValue | undefined> = {}
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await chatgptGet<InsightsPage>(pathname, { ...params, limit: 500, after });
    rows.push(...(page.data ?? []));
    if (!page.has_more || !page.last_id) break;
    after = page.last_id;
  }
  return rows;
}

export interface ChatgptAdAccount {
  id: string;
  name: string;
  currency: string;
  timezone: string;
}

/** GET /ad_account: la cuenta a la que está ligada la key. */
export async function getChatgptAdAccount(): Promise<ChatgptAdAccount> {
  const raw = await chatgptGet("/ad_account");
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? ""),
    currency: String(raw.currency_code ?? raw.currency ?? "MXN"),
    timezone: String(raw.timezone ?? "UTC"),
  };
}

interface InsightsPage {
  data?: Record<string, unknown>[];
  has_more?: boolean;
  last_id?: string | null;
}

/**
 * GET paginado de insights. Sigue `after=last_id` mientras `has_more`.
 * La API pide repetir los mismos parámetros de reporte en cada página.
 */
export async function chatgptGetInsightsAll(
  pathname: string,
  params: Record<string, ParamValue | undefined>
): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  let after: string | undefined;
  for (;;) {
    const page = await chatgptGet<InsightsPage>(pathname, {
      ...params,
      limit: PAGE_LIMIT,
      after,
    });
    rows.push(...(page.data ?? []));
    if (!page.has_more || !page.last_id) break;
    after = page.last_id;
  }
  return rows;
}
