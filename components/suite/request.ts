"use client";

import { apiFetch } from "@/lib/api-fetch";

export class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Petición JSON a la suite. Si el servidor no respondió JSON (sesión vencida, reinicio), lo dice claro. */
export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await apiFetch(path, {
    method,
    cache: "no-store",
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    throw new RequestError(
      (data as { error?: string } | null)?.error ?? "El servidor no respondió. Recarga la página e inténtalo otra vez.",
      res.status
    );
  }
  return data as T;
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
