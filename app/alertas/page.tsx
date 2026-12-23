import AiAnalysis from "@/components/suite/AiAnalysis";
import AlertsBoard from "@/components/suite/AlertsBoard";
import PageHero from "@/components/suite/PageHero";
import { aiAvailable } from "@/lib/ai";
import { getEvidence } from "@/lib/alertEvidence";
import { getAlertGroups } from "@/lib/alerts";
import type { SearchParams } from "@/lib/filters";
import { accountFor } from "@/lib/overview";
import { resolvePeriod } from "@/lib/period";

export const dynamic = "force-dynamic";

export default async function AlertsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const platform = sp.plataforma === "meta" || sp.plataforma === "google" ? sp.plataforma : undefined;
  const groups = {
    pending: getAlertGroups("pending", platform),
    done: getAlertGroups("done", platform),
    discarded: getAlertGroups("discarded", platform),
  };
  const active = groups.pending.filter((g) => g.active);
  const notices = active.reduce((a, g) => a + g.ids.length, 0);

  return (
    <>
      <PageHero
        title="Alertas"
        subtitle={
          active.length > 0
            ? `${notices} ${notices === 1 ? "aviso" : "avisos"} en ${active.length} ${active.length === 1 ? "campaña" : "campañas"}, con qué hacer en cada una`
            : "Lo que se sale de lo esperado en Meta y Google Ads"
        }
        actions={
          <AiAnalysis
            available={aiAvailable()}
            accounts={{ meta: accountFor("meta"), google: accountFor("google") }}
            period={resolvePeriod(sp)}
          />
        }
      />
      <AlertsBoard
        key={platform ?? "all"}
        groups={groups}
        evidence={getEvidence(groups)}
        platform={platform ?? "all"}
        initial={typeof sp.ver === "string" ? sp.ver : undefined}
      />
    </>
  );
}
