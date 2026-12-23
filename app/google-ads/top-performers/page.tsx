import { averageCost } from "@/components/suite/EntityPage";
import PageHero from "@/components/suite/PageHero";
import TopPage, { type Ranking } from "@/components/suite/TopPage";
import { listEntities } from "@/lib/entities";
import { getGoogleAccounts } from "@/lib/env";
import type { SearchParams } from "@/lib/filters";
import { getGoogleTopPerformers } from "@/lib/google/queries";
import { accountFor } from "@/lib/overview";
import { resolvePeriod } from "@/lib/period";

export const dynamic = "force-dynamic";

export default async function GoogleTopPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const period = resolvePeriod(sp);
  const accountId = accountFor("google", typeof sp.accountId === "string" ? sp.accountId : undefined);
  const top = getGoogleTopPerformers(accountId, period.dateFrom, period.dateTo);
  const campaigns = listEntities("google", "campaign", accountId, period);
  const byId = new Map([...campaigns, ...listEntities("google", "keyword", accountId, period)].map((r) => [r.id, r]));
  const pick = (list: Array<{ id: string; ad_group_id?: string }>) =>
    list.flatMap((r) => byId.get(r.ad_group_id ? `${r.ad_group_id}~${r.id}` : r.id) ?? []);
  const base = { singular: "Campaña", context: "tipo" };
  const rankings: Ranking[] = [
    { ...base, key: "cost", label: "Menor costo", rows: pick(top.byCpl), sort: { key: "cpl", desc: false }, empty: "Ninguna campaña con al menos $20 de gasto trajo conversiones en este periodo." },
    { ...base, key: "volume", label: "Más contactos", rows: pick(top.byConversions), sort: { key: "contacts", desc: true }, empty: "Ninguna campaña trajo conversiones en este periodo." },
    { ...base, key: "ctr", label: "Más interés", rows: pick(top.byCtr), sort: { key: "ctr", desc: true }, empty: "Ninguna campaña llegó a 100 impresiones en este periodo." },
    { key: "keywords", label: "Palabras clave", singular: "Palabra clave", context: "concordancia · campaña › grupo", rows: pick(top.keywordsByCpl), sort: { key: "cpl", desc: false }, empty: "Ninguna palabra clave trajo conversiones en este periodo." },
  ];
  return (
    <>
      <PageHero platform="google" title="Mejores resultados" subtitle="Las campañas y palabras clave que más rinden en el periodo" />
      <TopPage rankings={rankings} average={averageCost(campaigns)} period={period} accounts={getGoogleAccounts()} accountId={accountId} />
    </>
  );
}
