/** Todo lo que pinta la página de Presupuesto, calculado una sola vez en el servidor. */
import { chatgptAdsConfigured } from "../env";
import { googleAdsConnected } from "../google/oauth";
import { totals } from "../metrics";
import { accountFor, getPlatformSeries } from "../overview";
import { addDays } from "../dateRanges";
import { monthName, monthRange, todayMx } from "../period";
import type { CampaignCategory } from "../campaignCategory";
import { PLATFORM_KEYS, type PlatformKey } from "../platforms";
import { allocateBudget } from "./allocate";
import {
  fetchGoogleTracks,
  fetchMetaTracks,
  getBudgetNavigatorState,
  recalculateBudgetNavigator,
  type BudgetNavigatorState,
} from "./engine";
import { getGoals, type CategoryGoal } from "./goals";

/** Días recientes con los que el simulador calcula el gasto y los resultados por día. */
const SIMULATE_DAYS = 14;
/** De −50 % a +100 %, de 5 en 5. */
const STEPS = Array.from({ length: 31 }, (_, i) => -50 + i * 5);

export interface SimCampaign {
  key: string;
  platform: "meta" | "google";
  id: string;
  name: string;
  category: CampaignCategory;
  /** Presupuesto diario leído en vivo; null si no vive en la campaña. */
  budget: number | null;
  dailySpend: number;
  dailyResults: number;
}

export interface BudgetView {
  month: string;
  budget: number;
  consumed: number;
  byPlatform: Array<{ platform: PlatformKey; spend: number }>;
  /** Todos los días del mes; los que faltan van sin gasto. */
  days: Array<{ date: string; total: number; spend: Array<{ platform: PlatformKey; spend: number }> }>;
  /** El mes pasado hasta este mismo día y completo; null si no hay datos. */
  lastMonth: { name: string; day: number; toDay: number; total: number } | null;
  runRate: number;
  daysLeft: number;
  projected: number;
  /** Lo que debería ir gastado hoy si el mes se gastara parejo. */
  expected: number;
  elapsed: number;
  chatgptAuto: boolean;
  chatgptSpend: number;
  computedAt: string;
  goals: Partial<Record<CampaignCategory, CategoryGoal>>;
  /** Cómo va hoy cada meta (últimos 31 días). */
  today: { roas: number | null; cpl: number | null; cpc: number | null };
  campaigns: SimCampaign[];
  /** Reparto del presupuesto diario por campaña para cada paso del simulador. */
  plan: Array<{ step: number; total: number; targets: Record<string, number> }>;
}

async function currentState(): Promise<BudgetNavigatorState> {
  const state = getBudgetNavigatorState();
  return state && !state.isStale ? state : { ...(await recalculateBudgetNavigator()), isStale: false };
}

export async function getBudgetView(): Promise<BudgetView> {
  const state = await currentState();
  const today = todayMx();
  const month = monthRange(today);
  const last = monthRange(today, -1);
  const days = Number(month.dateTo.slice(8));
  const day = Number(today.slice(8));

  // La "comparación" es el mes pasado completo: de ahí salen su total y lo que llevaba a este día.
  const series = PLATFORM_KEYS.map((platform) =>
    getPlatformSeries(platform, { dateFrom: month.dateFrom, dateTo: today, compareKey: "month", compare: last })
  );
  const byPlatform = series.map((s) => ({
    platform: s.platform,
    spend: s.platform === "chatgpt" ? state.chatgptAdsSpend : totals(s.current).spend,
  }));
  const byDay = Array.from({ length: days }, (_, i) => {
    const spend = series.map((s) => ({ platform: s.platform, spend: s.current[i]?.spend ?? 0 })).filter((p) => p.spend > 0);
    return { date: addDays(month.dateFrom, i), total: spend.reduce((a, p) => a + p.spend, 0), spend };
  });
  const lastDay = Math.min(day, Number(last.dateTo.slice(8)));
  const lastSpend = (n?: number) => series.reduce((a, s) => a + totals((s.previous ?? []).slice(0, n)).spend, 0);
  const lastTotal = lastSpend();
  const consumed = byPlatform.reduce((a, p) => a + p.spend, 0);
  const daysLeft = days - day;

  const sum = (category: CampaignCategory) =>
    state.campaignSnapshots
      .filter((c) => c.category === category)
      .reduce((a, c) => ({ spend: a.spend + c.spend, results: a.results + c.conversions, value: a.value + c.value }), { spend: 0, results: 0, value: 0 });
  const sales = sum("sales");
  const leads = sum("leads");
  const traffic = sum("traffic");
  const goals = getGoals();

  const metaAccount = accountFor("meta");
  const googleAccount = googleAdsConnected() ? accountFor("google") : "";
  const tracks = [...(metaAccount ? fetchMetaTracks(metaAccount) : []), ...(googleAccount ? fetchGoogleTracks(googleAccount) : [])];
  const budgets = new Map(state.campaignSnapshots.map((c) => [`${c.platform}:${c.campaignId}`, c.currentDailyBudget]));
  const campaigns: SimCampaign[] = tracks
    .filter((t) => t.active)
    .map((t) => {
      const key = `${t.platform}:${t.campaignId}`;
      const recent = t.daily.slice(-SIMULATE_DAYS);
      const n = Math.max(1, recent.length);
      return {
        key,
        platform: t.platform,
        id: t.campaignId,
        name: t.name,
        category: t.category,
        budget: budgets.get(key) ?? null,
        dailySpend: recent.reduce((a, d) => a + d.spend, 0) / n,
        dailyResults: recent.reduce((a, d) => a + d.conversions, 0) / n,
      };
    })
    .sort((a, b) => b.dailySpend - a.dailySpend);

  const plan = STEPS.map((step) => {
    const total = (state.monthlyBudget / days) * (1 + step / 100);
    const shares = allocateBudget(
      state.campaignSnapshots.map((c) => ({ ...c, campaignId: `${c.platform}:${c.campaignId}` })),
      total,
      { roas: goals.sales?.roasTarget, cpl: goals.leads?.cpaTarget, cpc: goals.traffic?.cpaTarget }
    );
    return { step, total, targets: Object.fromEntries(shares.map((s) => [s.campaignId, s.targetDailyBudget])) };
  });

  return {
    month: today,
    budget: state.monthlyBudget,
    consumed,
    byPlatform: byPlatform.filter((p) => p.spend > 0 || p.platform !== "chatgpt" || chatgptAdsConfigured()),
    days: byDay,
    lastMonth: lastTotal > 0 ? { name: monthName(last.dateFrom).split(" ")[0], day: lastDay, toDay: lastSpend(lastDay), total: lastTotal } : null,
    runRate: state.totalDailyRunRate,
    daysLeft,
    projected: consumed + state.totalDailyRunRate * daysLeft,
    expected: (state.monthlyBudget * day) / days,
    elapsed: day / days,
    chatgptAuto: state.chatgptAdsAuto,
    chatgptSpend: state.chatgptAdsSpend,
    computedAt: state.computedAt,
    goals,
    today: {
      roas: sales.value > 0 ? sales.value / sales.spend : null,
      cpl: leads.results > 0 ? leads.spend / leads.results : null,
      cpc: traffic.results > 0 ? traffic.spend / traffic.results : null,
    },
    campaigns,
    plan: plan.some((p) => Object.keys(p.targets).length > 0) ? plan : [],
  };
}
