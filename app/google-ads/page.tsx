import OverviewPage from "@/components/suite/OverviewPage";
import type { SearchParams } from "@/lib/filters";

export const dynamic = "force-dynamic";

export default function GoogleAdsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <OverviewPage platform="google" searchParams={searchParams} />;
}
