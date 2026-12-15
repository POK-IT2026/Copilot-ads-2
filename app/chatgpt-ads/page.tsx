import ChatgptSyncButton from "@/components/ChatgptSyncButton";
import EmptyState from "@/components/EmptyState";
import KpiCard from "@/components/KpiCard";
import SortableTable from "@/components/SortableTable";
import SpendChart from "@/components/SpendChart";
import {
  getChatgptAccountId,
  getChatgptDailySeries,
  getChatgptKpis,
  getLastChatgptSync,
  listChatgptCampaigns,
} from "@/lib/chatgpt/queries";
import { addDays, getPeriodLengthDays } from "@/lib/dateRanges";
import { chatgptAdsConfigured } from "@/lib/env";
import { resolveFilters, type SearchParams } from "@/lib/filters";
import { fmtDecimal, fmtInt, fmtMoney, fmtPercent } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ChatgptAdsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const { dateFrom, dateTo } = resolveFilters(sp, []);

  if (!chatgptAdsConfigured()) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-ink">ChatGPT Ads</h1>
        <EmptyState
          title="ChatGPT Ads no está conectado"
          hint="Crea una API key en ChatGPT Ads Manager (Configuración → General → Claves de API) y agrégala a .env.local como OPENAI_ADS_API_KEY. Después reinicia el servidor."
        />
      </div>
    );
  }

  const accountId = getChatgptAccountId();
  const lastSync = getLastChatgptSync();
  const kpis = accountId ? getChatgptKpis(accountId, dateFrom, dateTo) : null;
  const series = accountId ? getChatgptDailySeries(accountId, dateFrom, dateTo) : [];
  const campaigns = accountId ? listChatgptCampaigns(accountId, dateFrom, dateTo) : [];

  const byDate = new Map(series.map((p) => [p.date, p]));
  const chartData = Array.from({ length: getPeriodLengthDays(dateFrom, dateTo) }, (_, i) => {
    const date = addDays(dateFrom, i);
    return { date, spend: byDate.get(date)?.spend ?? 0 };
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">ChatGPT Ads</h1>
          <p className="text-sm text-muted">
            {accountId ?? "Sin sincronizar"} · {dateFrom} a {dateTo}
            {kpis ? ` · ${kpis.currency}` : ""}
          </p>
          {lastSync && (
            <p className={`text-xs ${lastSync.status === "error" ? "text-critical" : "text-muted"}`}>
              Última sync: {lastSync.finished_at ?? lastSync.started_at} UTC ·{" "}
              {lastSync.status === "error"
                ? `error: ${lastSync.error}`
                : `${lastSync.date_from} a ${lastSync.date_to}`}
            </p>
          )}
        </div>
        <ChatgptSyncButton dateFrom={dateFrom} dateTo={dateTo} />
      </div>

      <p className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-ink-2">
        El gasto de ChatGPT Ads se finaliza con horas de retraso: el gasto de hoy y de ayer puede
        aparecer en 0 o cambiar. Cada sincronización vuelve a traer los últimos 3 días.
      </p>

      {!accountId || !kpis ? (
        <EmptyState
          title="Todavía no hay datos de ChatGPT Ads"
          hint="Dale a «Sincronizar ChatGPT Ads». El sync automático también corre cada hora."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KpiCard label="Gasto" value={fmtMoney(kpis.spend)} />
            <KpiCard label="Impresiones" value={fmtInt(kpis.impressions)} />
            <KpiCard label="Clics" value={fmtInt(kpis.clicks)} sub={`CTR ${fmtPercent(kpis.ctr)}`} />
            <KpiCard label="CPC" value={kpis.clicks > 0 ? fmtMoney(kpis.cpc) : "-"} />
            <KpiCard label="CPM" value={kpis.impressions > 0 ? fmtMoney(kpis.cpm) : "-"} />
            <KpiCard label="Conversiones" value={fmtDecimal(kpis.conversions)} />
            <KpiCard
              label="Costo por conversión"
              value={kpis.conversions > 0 ? fmtMoney(kpis.cpa) : "-"}
            />
            <KpiCard label="Campañas con datos" value={fmtInt(campaigns.length)} />
          </div>

          <SpendChart data={chartData} title="Gasto diario ChatGPT Ads" />

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-ink">Campañas</h2>
            <SortableTable
              columns={[
                { key: "name", label: "Campaña" },
                { key: "spend", label: "Gasto", format: "money" },
                { key: "impressions", label: "Impresiones", format: "int" },
                { key: "clicks", label: "Clics", format: "int" },
                { key: "ctr", label: "CTR", format: "percent" },
                { key: "cpc", label: "CPC", format: "money" },
                { key: "cpm", label: "CPM", format: "money" },
                { key: "conversions", label: "Conversiones", format: "decimal" },
                { key: "cpa", label: "Costo/conv.", format: "money" },
              ]}
              rows={campaigns as unknown as Record<string, unknown>[]}
              initialSort="spend"
            />
          </section>
        </>
      )}
    </div>
  );
}
