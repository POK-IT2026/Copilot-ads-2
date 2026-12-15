import Link from "next/link";
import CampaignEditor from "@/components/CampaignEditor";
import EmptyState from "@/components/EmptyState";
import {
  availablePlatforms,
  isPlatform,
  LEVEL_LABELS,
  listChangeLog,
  PLATFORM_LABELS,
  type EditorPlatform,
} from "@/lib/editor";
import type { SearchParams } from "@/lib/filters";

export const dynamic = "force-dynamic";

const ALL: EditorPlatform[] = ["meta", "google", "chatgpt"];

export default async function EditorPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const available = availablePlatforms();
  const requested = typeof sp.platform === "string" ? sp.platform : undefined;
  const platform = isPlatform(requested) && available.includes(requested) ? requested : available[0];
  const history = listChangeLog(50);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-ink">Editor de campañas</h1>
        <p className="text-sm text-muted">
          Edita nombre, estado, presupuesto diario y fecha de fin de campañas, grupos y anuncios.
          Los datos se leen en vivo de cada plataforma y cada cambio pide confirmación.
        </p>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Plataforma">
        {ALL.map((p) => {
          const enabled = available.includes(p);
          const active = p === platform;
          return enabled ? (
            <Link
              key={p}
              href={`/editor?platform=${p}`}
              aria-current={active ? "page" : undefined}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                active
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-surface text-ink-2 hover:bg-page hover:text-ink"
              }`}
            >
              {PLATFORM_LABELS[p]}
            </Link>
          ) : (
            <span
              key={p}
              title="Faltan credenciales para esta plataforma"
              className="cursor-not-allowed rounded-md border border-line bg-page px-3 py-1.5 text-sm text-muted"
            >
              {PLATFORM_LABELS[p]} (sin conectar)
            </span>
          );
        })}
      </nav>

      {platform ? (
        <CampaignEditor key={platform} platform={platform} levelLabels={LEVEL_LABELS[platform]} />
      ) : (
        <EmptyState
          title="No hay plataformas conectadas"
          hint="Configura las credenciales de Meta, Google o ChatGPT Ads en .env.local."
        />
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-ink">Historial de cambios</h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted">Todavía no se ha aplicado ningún cambio desde el editor.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-3 py-2.5 font-medium">Fecha (UTC)</th>
                  <th className="px-3 py-2.5 font-medium">Plataforma</th>
                  <th className="px-3 py-2.5 font-medium">Elemento</th>
                  <th className="px-3 py-2.5 font-medium">Cambios</th>
                  <th className="px-3 py-2.5 font-medium">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b border-line/60 align-top last:border-0">
                    <td className="whitespace-nowrap px-3 py-2 text-ink-2">{h.created_at}</td>
                    <td className="px-3 py-2 text-ink-2">{PLATFORM_LABELS[h.platform]}</td>
                    <td className="px-3 py-2">
                      <span className="text-[11px] uppercase tracking-wide text-muted">
                        {LEVEL_LABELS[h.platform][h.level]}
                      </span>
                      <span className="block text-ink">{h.entity_name}</span>
                    </td>
                    <td className="px-3 py-2">
                      <ul className="space-y-0.5">
                        {h.changes.map((c) => (
                          <li key={c.field} className="text-ink-2">
                            <span className="text-muted">{c.label}:</span> {c.from} → {c.to}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-3 py-2">
                      {h.status === "success" ? (
                        <span className="text-good-ink">Aplicado</span>
                      ) : (
                        <span className="text-critical" title={h.error ?? undefined}>
                          Error: {h.error}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
