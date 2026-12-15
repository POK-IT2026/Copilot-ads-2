import { NextResponse } from "next/server";
import { isLevel, isPlatform, previewChanges, type EditorChanges } from "@/lib/editor";

export const dynamic = "force-dynamic";

/**
 * POST /api/editor/preview
 * Body: { platform, level, id, changes: { name?, status?, dailyBudget?, endDate? } }
 * Lee el estado en vivo y devuelve qué cambiaría. No modifica nada.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    platform?: string;
    level?: string;
    id?: string;
    changes?: EditorChanges;
  };
  if (!isPlatform(body.platform) || !isLevel(body.level) || !body.id || !body.changes) {
    return NextResponse.json({ error: "platform, level, id y changes son requeridos" }, { status: 400 });
  }
  try {
    return NextResponse.json(await previewChanges(body.platform, body.level, body.id, body.changes));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
