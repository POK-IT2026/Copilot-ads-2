import EntityPage from "@/components/suite/EntityPage";
import type { SearchParams } from "@/lib/filters";

export const dynamic = "force-dynamic";

export default function MetaCampaignsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <EntityPage platform="meta" level="campaign" searchParams={searchParams} />;
}
