import EntityPage from "@/components/suite/EntityPage";
import type { SearchParams } from "@/lib/filters";

export const dynamic = "force-dynamic";

export default function GoogleCampaignsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <EntityPage platform="google" level="campaign" searchParams={searchParams} />;
}
