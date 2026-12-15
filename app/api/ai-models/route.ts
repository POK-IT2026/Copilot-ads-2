import { NextResponse } from "next/server";
import { aiAvailable, defaultAiModel, favoriteAiModels, listAiModels } from "@/lib/ai";

export const dynamic = "force-dynamic";

/** GET /api/ai-models -- modelos disponibles en OpenRouter para el selector. */
export async function GET() {
  const favorites = favoriteAiModels();
  let models: Array<{ id: string; name: string }> = [];
  let error: string | undefined;
  try {
    models = await listAiModels();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  return NextResponse.json({
    available: aiAvailable(),
    defaultModel: defaultAiModel(),
    favorites,
    models,
    error,
  });
}
