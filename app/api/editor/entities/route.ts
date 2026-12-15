import { NextResponse } from "next/server";
import { getAdapter, isLevel, isPlatform } from "@/lib/editor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/editor/entities?platform=meta|google|chatgpt&level=campaign|group|ad&parentId=
 * Lista en vivo (directo de la plataforma) las campañas, o los grupos /
 * anuncios de un padre.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const platform = url.searchParams.get("platform");
  const level = url.searchParams.get("level") ?? "campaign";
  const parentId = url.searchParams.get("parentId") ?? undefined;
  if (!isPlatform(platform) || !isLevel(level)) {
    return NextResponse.json({ error: "platform o level inválido" }, { status: 400 });
  }
  try {
    const adapter = getAdapter(platform);
    const [entities, account] = await Promise.all([adapter.list(level, parentId), adapter.account()]);
    return NextResponse.json({ entities, account });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 502 }
    );
  }
}
