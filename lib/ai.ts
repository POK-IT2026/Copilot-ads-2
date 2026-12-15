/**
 * Análisis con IA vía OpenRouter (https://openrouter.ai): una sola API key
 * para usar modelos de varios proveedores (Claude, GPT, Gemini, Llama...).
 * La API es compatible con OpenAI Chat Completions, así que basta con fetch.
 *
 * Variables:
 *  - OPENROUTER_API_KEY  (requerida)
 *  - OPENROUTER_MODEL    modelo por defecto (default "openrouter/auto", que
 *                        deja que OpenRouter elija el modelo)
 *  - OPENROUTER_MODELS   opcional: lista separada por coma de modelos
 *                        favoritos que aparecen primero en el selector
 */

const OPENROUTER_BASE = "https://openrouter.ai/api/v1";
const FALLBACK_MODEL = "openrouter/auto";
const MODEL_ID_RE = /^[A-Za-z0-9._\-:/]{3,120}$/;

export function aiAvailable(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY?.trim());
}

export function defaultAiModel(): string {
  return process.env.OPENROUTER_MODEL?.trim() || FALLBACK_MODEL;
}

export function favoriteAiModels(): string[] {
  return (process.env.OPENROUTER_MODELS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => MODEL_ID_RE.test(s));
}

export function isValidModelId(model: string): boolean {
  return MODEL_ID_RE.test(model);
}

export interface AiModelOption {
  id: string;
  name: string;
}

let modelsCache: { at: number; models: AiModelOption[] } | null = null;

/** Catálogo público de modelos de OpenRouter (cacheado 1 hora). */
export async function listAiModels(): Promise<AiModelOption[]> {
  if (modelsCache && Date.now() - modelsCache.at < 60 * 60 * 1000) return modelsCache.models;
  const res = await fetch(`${OPENROUTER_BASE}/models`, { cache: "no-store" });
  if (!res.ok) throw new Error(`OpenRouter /models ${res.status}`);
  const body = (await res.json()) as { data?: Array<{ id?: string; name?: string }> };
  const models = (body.data ?? [])
    .filter((m): m is { id: string; name?: string } => typeof m.id === "string")
    .map((m) => ({ id: m.id, name: m.name ?? m.id }))
    .sort((a, b) => a.id.localeCompare(b.id));
  modelsCache = { at: Date.now(), models };
  return models;
}

const SYSTEM_PROMPT = `Eres un analista senior de paid media. Recibirás un JSON con KPIs
agregados, campañas y hallazgos de reglas automáticas de una cuenta publicitaria
(Meta Ads o Google Ads). Responde en español con un análisis breve y accionable:

1. Diagnóstico general de la cuenta (2-3 frases).
2. Las 3 acciones más importantes, ordenadas por impacto, cada una con el
   dato que la justifica.
3. Riesgos o cosas a vigilar.

Usa Markdown simple (títulos y listas). No inventes datos que no estén en el JSON.`;

export interface AiAnalysisInput {
  platform: "meta" | "google";
  accountId: string;
  dateFrom: string;
  dateTo: string;
  kpis: Record<string, number>;
  campaigns: Array<Record<string, unknown>>;
  findings: Array<Record<string, unknown>>;
}

export interface AiAnalysisResult {
  analysis: string;
  /** Modelo que respondió realmente (con openrouter/auto puede variar). */
  model: string;
}

export async function generateAiAnalysis(
  input: AiAnalysisInput,
  model = defaultAiModel()
): Promise<AiAnalysisResult> {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) {
    throw new Error("OPENROUTER_API_KEY no está configurada — el análisis con IA es opcional");
  }
  if (!isValidModelId(model)) throw new Error(`Modelo inválido: ${model}`);

  const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      // Opcionales: identifican la app en el panel de uso de OpenRouter.
      "X-Title": "Campaign Copilot",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Datos de la cuenta:\n\n${JSON.stringify(input, null, 2)}` },
      ],
    }),
  });
  const body = (await res.json().catch(() => null)) as {
    model?: string;
    choices?: Array<{ message?: { content?: string | null } }>;
    error?: { message?: string; code?: number | string };
  } | null;

  if (!res.ok || body?.error) {
    throw new Error(
      `OpenRouter ${res.status}: ${body?.error?.message ?? "error desconocido"}`
    );
  }
  const analysis = body?.choices?.[0]?.message?.content?.trim();
  if (!analysis) throw new Error("El modelo no devolvió texto");
  return { analysis, model: body?.model ?? model };
}
