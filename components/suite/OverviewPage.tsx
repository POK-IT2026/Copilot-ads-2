import { getAlertGroups } from "@/lib/alerts";
import { BASE_PATH } from "@/lib/api-fetch";
import { listEntities } from "@/lib/entities";
import { getGoogleAccounts, getMetaAccounts } from "@/lib/env";
import type { SearchParams } from "@/lib/filters";
import { fmtMoney } from "@/lib/format";
import { explainChange, type ChangeNote } from "@/lib/metrics";
import { accountFor, getPlatformSeries } from "@/lib/overview";
import { fmtRange, resolvePeriod } from "@/lib/period";
import { PLATFORM_INFO, PLATFORM_KEYS, type PlatformKey } from "@/lib/platforms";
import FilterBar from "./FilterBar";
import Icon from "./Icon";
import Overview from "./Overview";
import PageHero from "./PageHero";

/** Resumen de las tres plataformas juntas o de una sola. */
export default async function OverviewPage({
  platform,
  searchParams,
}: {
  platform?: PlatformKey;
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const period = resolvePeriod(sp);
  const requested = typeof sp.accountId === "string" ? sp.accountId : undefined;
  const accountId = platform ? accountFor(platform, requested) : "";
  const series = (platform ? [platform] : PLATFORM_KEYS).map((p) => getPlatformSeries(p, period, requested));
  const alerts = platform === "chatgpt" ? [] : getAlertGroups("pending", platform).filter((g) => g.active);
  const campaigns = platform ? listEntities(platform, "campaign", accountId, period) : undefined;

  // Si la base no llega tan atrás no hay contra qué comparar: todo salía como «Nuevo».
  const comparable = series.some((s) => s.previous?.some((d) => d.spend > 0 || d.impressions > 0));
  const notes: ChangeNote[] = [];
  if (platform && campaigns) {
    const note = explainChange(series[0], PLATFORM_INFO[platform].name);
    if (note) notes.push(note);
    campaigns
      .filter((c) => c.active && c.cpl !== null && c.previousCpl !== null)
      .map((c) => ({ ...c, change: ((c.cpl! - c.previousCpl!) / c.previousCpl!) * 100 }))
      .filter((c) => Math.abs(c.change) >= 5)
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
      .slice(0, 2)
      .forEach((c) =>
        notes.push({
          platform,
          title: `${c.name} ${c.change > 0 ? "subió" : "bajó"} ${Math.abs(c.change).toFixed(0)}\u00a0%`,
          detail: `Su costo por contacto pasó de ${fmtMoney(c.previousCpl)} a ${fmtMoney(c.cpl)}.`,
        })
      );
  }

  return (
    <>
      <PageHero
        platform={platform}
        title="Resumen"
        subtitle={platform ? `${PLATFORM_INFO[platform].name} · contactos, costo y gasto` : "Meta, Google y ChatGPT Ads juntos"}
        actions={
          // <a> con BASE_PATH: una liga normal no recibe el prefijo de Next.
          <a className="ms-btn" href={`${BASE_PATH}/api/export/ad-spend?dateFrom=${period.dateFrom}&dateTo=${period.dateTo}`}>
            <Icon name="download" />
            <span className="ms-hide-2">Descargar gasto</span>
          </a>
        }
      />
      {typeof sp.google_error === "string" && (
        <p className="ms-card ms-note bad">Google Ads no se pudo conectar: {sp.google_error}</p>
      )}
      <FilterBar
        period={period}
        platform={platform ?? "all"}
        accounts={platform === "meta" ? getMetaAccounts() : platform === "google" ? getGoogleAccounts() : []}
        accountId={accountId}
        note={
          period.compare
            ? `${comparable ? "Comparado con" : "Sin datos para comparar del"} ${fmtRange(period.compare.dateFrom, period.compare.dateTo)}`
            : undefined
        }
      />
      <Overview
        series={series}
        period={period}
        comparable={comparable}
        alerts={alerts.slice(0, platform ? 3 : 5)}
        alertTotal={alerts.length}
        campaigns={campaigns}
        notes={notes}
      />
    </>
  );
}
