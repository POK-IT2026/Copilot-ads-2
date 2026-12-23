import Editor from "@/components/suite/Editor";
import PageHero from "@/components/suite/PageHero";
import { availablePlatforms, isPlatform, LEVEL_LABELS, listChangeLog } from "@/lib/editor";
import type { SearchParams } from "@/lib/filters";

export const dynamic = "force-dynamic";

export default async function EditorPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const available = availablePlatforms();
  const platform = isPlatform(sp.platform) && available.includes(sp.platform) ? sp.platform : available[0];
  const query = typeof sp.q === "string" ? sp.q : "";

  return (
    <>
      <PageHero title="Editor de campañas" subtitle="Nombre, estado, presupuesto y fecha de fin. Cada cambio se revisa antes de aplicarse en la cuenta real." />
      {platform ? (
        <Editor key={`${platform}:${query}`} platform={platform} available={available} labels={LEVEL_LABELS} history={listChangeLog(200)} initialQuery={query} />
      ) : (
        <div className="ms-card ms-empty">
          <b>No hay plataformas conectadas</b>
          <p>Faltan sus credenciales en el servidor. Pídelas a TI.</p>
        </div>
      )}
    </>
  );
}
