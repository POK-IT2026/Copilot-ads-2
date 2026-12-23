import Creatives from "@/components/suite/Creatives";
import PageHero from "@/components/suite/PageHero";
import { listEntities } from "@/lib/entities";
import { getMetaAccounts } from "@/lib/env";
import type { SearchParams } from "@/lib/filters";
import { classifyCreatives } from "@/lib/meta/queries";
import { accountFor } from "@/lib/overview";
import { resolvePeriod } from "@/lib/period";

export const dynamic = "force-dynamic";

export default async function CreativesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const period = resolvePeriod(sp);
  const accountId = accountFor("meta", typeof sp.accountId === "string" ? sp.accountId : undefined);
  const buckets = new Map(classifyCreatives(accountId, period.dateFrom, period.dateTo).map((c) => [c.ad.id, c.bucket]));
  const items = listEntities("meta", "ad", accountId, period).map((row) => ({ row, bucket: buckets.get(row.id) ?? ("no_data" as const) }));
  // Del más barato al más caro; los que no traen contactos, por lo que han gastado.
  items.sort((a, b) => (a.row.cpl ?? Infinity) - (b.row.cpl ?? Infinity) || b.row.spend - a.row.spend);

  return (
    <>
      <PageHero platform="meta" title="Creativos" subtitle="Qué anuncios traen contactos baratos y cuáles toca cambiar" />
      <Creatives items={items} period={period} accounts={getMetaAccounts()} accountId={accountId} />
    </>
  );
}
