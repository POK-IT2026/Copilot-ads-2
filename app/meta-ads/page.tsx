import OverviewPage from "@/components/suite/OverviewPage";
import type { SearchParams } from "@/lib/filters";

export const dynamic = "force-dynamic";

export default function MetaAdsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <OverviewPage platform="meta" searchParams={searchParams} />;
}
