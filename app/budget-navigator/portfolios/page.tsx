import PageHero from "@/components/suite/PageHero";
import Portfolios, { type PortfolioCampaign } from "@/components/suite/Portfolios";
import { listPortfolios, portfolioIdByCampaign } from "@/lib/budgetNavigator/portfolios";
import { listEntities } from "@/lib/entities";
import { accountFor } from "@/lib/overview";
import { presetRange } from "@/lib/period";

export const dynamic = "force-dynamic";

export default function PortfoliosPage() {
  const assigned = portfolioIdByCampaign();
  const period = { ...presetRange("30"), compareKey: "none" as const, compare: null };
  const campaigns: PortfolioCampaign[] = (["meta", "google"] as const)
    .flatMap((p) => listEntities(p, "campaign", accountFor(p), period))
    .map((c) => ({
      key: `${c.platform}:${c.id}`,
      platform: c.platform,
      id: c.id,
      name: c.name,
      context: `${c.context} · ${c.status}`,
      spend: c.spend,
      contacts: c.contacts,
      portfolioId: assigned.get(`${c.platform}:${c.id}`) ?? null,
    }))
    .sort((a, b) => b.spend - a.spend);

  return (
    <>
      <PageHero title="Portafolios" subtitle="Junta campañas de Meta y Google para ver cuánto gastan y traen en conjunto. No mueve presupuesto." />
      <Portfolios portfolios={listPortfolios().map(({ id, name }) => ({ id, name }))} campaigns={campaigns} />
    </>
  );
}
