import { NextResponse } from "next/server";
import { addDays } from "@/lib/dateRanges";
import { syncChatgptAds } from "@/lib/chatgpt/sync";
import { chatgptAdsConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * POST /api/chatgpt-ads/sync -- Body opcional: { dateFrom, dateTo } (YYYY-MM-DD).
 * Por defecto sincroniza los últimos 30 días. Siempre vuelve a traer los
 * últimos 3 días porque el gasto se finaliza con retraso.
 */
export async function POST(request: Request) {
  if (!chatgptAdsConfigured()) {
    return NextResponse.json(
      { error: "Falta OPENAI_ADS_API_KEY en .env.local" },
      { status: 400 }
    );
  }
  try {
    const body = (await request.json().catch(() => ({}))) as {
      dateFrom?: string;
      dateTo?: string;
    };
    const today = new Date().toISOString().slice(0, 10);
    const dateTo = body.dateTo ?? today;
    const dateFrom = body.dateFrom ?? addDays(dateTo, -29);
    if (!DATE_RE.test(dateFrom) || !DATE_RE.test(dateTo)) {
      return NextResponse.json(
        { error: "Las fechas deben tener formato YYYY-MM-DD" },
        { status: 400 }
      );
    }
    const [from, to] = dateFrom <= dateTo ? [dateFrom, dateTo] : [dateTo, dateFrom];
    const result = await syncChatgptAds(from, to);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
