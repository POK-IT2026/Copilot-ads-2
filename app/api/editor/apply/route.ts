import { NextResponse } from "next/server";
import {
  applyChanges,
  ConflictError,
  isLevel,
  isPlatform,
  type ChangeLine,
  type EditorChanges,
} from "@/lib/editor";

export const dynamic = "force-dynamic";

/**
 * POST /api/editor/apply
 * Body: { platform, level, id, changes, confirmed: ChangeLine[] }
 * `confirmed` son las líneas que el usuario vio y aceptó en la vista
 * previa. Se vuelve a leer el estado en vivo; si no coincide, responde
 * 409 sin aplicar nada. Cada intento queda en el historial.
 */
export async function POST(request: Request) {
  // Solo JSON: un formulario de otro sitio no puede mandar application/json
  // sin preflight, así que no puede aplicar cambios con la sesión de Basic Auth.
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return NextResponse.json({ error: "Content-Type debe ser application/json" }, { status: 415 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    platform?: string;
    level?: string;
    id?: string;
    changes?: EditorChanges;
    confirmed?: ChangeLine[];
  };
  if (
    !isPlatform(body.platform) ||
    !isLevel(body.level) ||
    !body.id ||
    !body.changes ||
    !Array.isArray(body.confirmed)
  ) {
    return NextResponse.json(
      { error: "platform, level, id, changes y confirmed son requeridos" },
      { status: 400 }
    );
  }
  try {
    const result = await applyChanges(body.platform, body.level, body.id, body.changes, body.confirmed);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: err instanceof ConflictError ? 409 : 502 }
    );
  }
}
