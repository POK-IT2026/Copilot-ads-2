import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const VALID_STATUS = new Set(["pending", "done", "discarded"]);

/**
 * PATCH /api/recommendations
 * Body: { platform: "meta" | "google", ids: number[], status, note? }
 * Una alerta junta varios avisos de la misma campaña: se atienden todos a la
 * vez. Marcar como "done" requiere nota.
 */
export async function PATCH(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    platform?: string;
    ids?: unknown;
    status?: string;
    note?: string;
  };
  const { platform, status } = body;
  const note = body.note?.trim() || null;
  const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is number => Number.isInteger(id)) : [];

  if (platform !== "meta" && platform !== "google") {
    return NextResponse.json({ error: "platform debe ser meta o google" }, { status: 400 });
  }
  if (!status || !VALID_STATUS.has(status)) {
    return NextResponse.json({ error: "status debe ser pending, done o discarded" }, { status: 400 });
  }
  if (ids.length === 0) {
    return NextResponse.json({ error: "ids es requerido" }, { status: 400 });
  }
  if (status === "done" && !note) {
    return NextResponse.json({ error: "Escribe qué se hizo para marcarla como hecha" }, { status: 400 });
  }

  const db = getDb();
  const update = db.prepare(
    `UPDATE ${platform === "google" ? "google_ads_recommendations" : "meta_ads_recommendations"}
     SET status = @status,
         note = @note,
         resolved_at = CASE WHEN @status = 'pending' THEN NULL ELSE datetime('now') END
     WHERE id = @id`
  );
  const changed = db.transaction(() => ids.reduce((n, id) => n + update.run({ id, status, note }).changes, 0))();

  if (changed === 0) {
    return NextResponse.json({ error: "Alerta no encontrada" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, changed });
}
