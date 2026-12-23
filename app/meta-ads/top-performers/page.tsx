import { averageCost } from "@/components/suite/EntityPage";
import PageHero from "@/components/suite/PageHero";
import TopPage, { type Ranking } from "@/components/suite/TopPage";
import { listEntities } from "@/lib/entities";
import { getMetaAccounts } from "@/lib/env";
import type { SearchParams } from "@/lib/filters";
import { getTopPerformers } from "@/lib/meta/queries";
import { accountFor } from "@/lib/overview";
import { resolvePeriod } from "@/lib/period";

export const dynamic = "force-dynamic";

export default async function MetaTopPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const period = resolvePeriod(sp);
  const accountId = accountFor("meta", typeof sp.accountId === "string" ? sp.accountId : undefined);
  const top = getTopPerformers(accountId, period.dateFrom, period.dateTo);
  const byId = new Map(listEntities("meta", "ad", accountId, period).map((r) => [r.id, r]));
  const pick = (list: Array<{ id: string }>) => list.flatMap((r) => byId.get(r.id) ?? []);
  const base = { singular: "Anuncio", context: "campaña › conjunto" };
  const rankings: Ranking[] = [
    { ...base, key: "cost", label: "Menor costo", rows: pick(top.byCpl), sort: { key: "cpl", desc: false }, empty: "Ningún anuncio con al menos $20 de gasto trajo contactos en este periodo." },
    { ...base, key: "volume", label: "Más contactos", rows: pick(top.byResults), sort: { key: "contacts", desc: true }, empty: "Ningún anuncio trajo contactos en este periodo." },
    { ...base, key: "ctr", label: "Más interés", rows: pick(top.byCtr), sort: { key: "ctr", desc: true }, empty: "Ningún anuncio llegó a 1,000 impresiones en este periodo." },
  ];
  return (
    <>
      <PageHero platform="meta" title="Mejores resultados" subtitle="Los 10 anuncios que más rinden en el periodo" />
      <TopPage rankings={rankings} average={averageCost(listEntities("meta", "campaign", accountId, period))} period={period} accounts={getMetaAccounts()} accountId={accountId} />
    </>
  );
}
