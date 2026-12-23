import { listEntities, type EntityLevel, type EntityRow } from "@/lib/entities";
import { getGoogleAccounts, getMetaAccounts } from "@/lib/env";
import type { SearchParams } from "@/lib/filters";
import { fmtInt, fmtPesos } from "@/lib/format";
import { accountFor } from "@/lib/overview";
import { resolvePeriod } from "@/lib/period";
import { PLATFORM_INFO } from "@/lib/platforms";
import EntityTable from "./EntityTable";
import LevelTabs from "./LevelTabs";
import PageHero from "./PageHero";

interface LevelInfo {
  level: EntityLevel;
  path: string;
  title: string;
  tab: string;
  singular: string;
  context: string;
}

const LEVELS: Record<"meta" | "google", LevelInfo[]> = {
  meta: [
    { level: "campaign", path: "/meta-ads/campaigns", title: "Campañas", tab: "Campañas", singular: "Campaña", context: "tipo" },
    { level: "group", path: "/meta-ads/adsets", title: "Conjuntos de anuncios", tab: "Conjuntos", singular: "Conjunto", context: "campaña" },
    { level: "ad", path: "/meta-ads/ads", title: "Anuncios", tab: "Anuncios", singular: "Anuncio", context: "campaña › conjunto" },
  ],
  google: [
    { level: "campaign", path: "/google-ads/campaigns", title: "Campañas", tab: "Campañas", singular: "Campaña", context: "tipo" },
    { level: "group", path: "/google-ads/ad-groups", title: "Grupos de anuncios", tab: "Grupos", singular: "Grupo", context: "campaña" },
    { level: "keyword", path: "/google-ads/keywords", title: "Palabras clave", tab: "Palabras clave", singular: "Palabra clave", context: "concordancia · campaña › grupo" },
  ],
};

export function averageCost(campaigns: EntityRow[]): number | null {
  const contacts = campaigns.reduce((a, r) => a + r.contacts, 0);
  return contacts > 0 ? campaigns.reduce((a, r) => a + r.spend, 0) / contacts : null;
}

/** Campañas, conjuntos o grupos, anuncios y palabras clave: la misma página para Meta y Google. */
export default async function EntityPage({
  platform,
  level,
  searchParams,
}: {
  platform: "meta" | "google";
  level: EntityLevel;
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const period = resolvePeriod(sp);
  const accountId = accountFor(platform, typeof sp.accountId === "string" ? sp.accountId : undefined);
  const levels = LEVELS[platform];
  const at = levels.findIndex((l) => l.level === level);
  const info = levels[at];
  const rows = listEntities(platform, level, accountId, period);
  const below = levels.slice(at + 1).flatMap((l) => listEntities(platform, l.level, accountId, period));
  const parts: Record<string, EntityRow[]> = {};
  for (const r of below) (parts[r.context] ??= []).push(r);
  const campaigns = level === "campaign" ? rows : listEntities(platform, "campaign", accountId, period);
  const name = PLATFORM_INFO[platform].name;

  return (
    <>
      <PageHero
        platform={platform}
        title={info.title}
        subtitle={`${fmtInt(rows.length)} en ${name} · ${fmtPesos(rows.reduce((a, r) => a + r.spend, 0))} de gasto en el periodo`}
      />
      <EntityTable
        key={level}
        rows={rows}
        parts={parts}
        singular={info.singular}
        contextLabel={info.context}
        average={averageCost(campaigns)}
        accountId={accountId}
        accounts={platform === "meta" ? getMetaAccounts() : getGoogleAccounts()}
        period={period}
        hasStatus={level !== "keyword"}
        tabs={<LevelTabs tabs={levels.map((l) => ({ href: l.path, label: l.tab }))} />}
        emptyText={
          accountId
            ? undefined
            : `${name} no está conectado: faltan sus credenciales en el servidor.`
        }
      />
    </>
  );
}
