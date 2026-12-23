"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useMobileNav } from "./MobileNav";
import Icon from "./suite/Icon";
import PlatformChip from "./suite/PlatformChip";
import type { PlatformKey } from "@/lib/platforms";
import { BASE_PATH } from "@/lib/api-fetch";

interface NavItem {
  href: string;
  label: string;
}

const SECTIONS: Array<{ title: string; platform?: PlatformKey; items: NavItem[] }> = [
  {
    title: "General",
    items: [
      { href: "/", label: "Resumen" },
      { href: "/budget-navigator", label: "Presupuesto" },
      { href: "/budget-navigator/portfolios", label: "Portafolios" },
      { href: "/alertas", label: "Alertas" },
      { href: "/editor", label: "Editor de campañas" },
    ],
  },
  {
    title: "Meta Ads",
    platform: "meta",
    items: [
      { href: "/meta-ads", label: "Resumen" },
      { href: "/meta-ads/campaigns", label: "Campañas" },
      { href: "/meta-ads/adsets", label: "Conjuntos de anuncios" },
      { href: "/meta-ads/ads", label: "Anuncios" },
      { href: "/meta-ads/creatives", label: "Creativos" },
      { href: "/meta-ads/top-performers", label: "Mejores resultados" },
    ],
  },
  {
    title: "Google Ads",
    platform: "google",
    items: [
      { href: "/google-ads", label: "Resumen" },
      { href: "/google-ads/campaigns", label: "Campañas" },
      { href: "/google-ads/ad-groups", label: "Grupos de anuncios" },
      { href: "/google-ads/keywords", label: "Palabras clave" },
      { href: "/google-ads/top-performers", label: "Mejores resultados" },
    ],
  },
  { title: "ChatGPT Ads", platform: "chatgpt", items: [{ href: "/chatgpt-ads", label: "Resumen" }] },
];

/** Lo que se conserva al cambiar de página: el periodo y con qué se compara. */
const KEPT = ["dateFrom", "dateTo", "comparePreset", "compareFrom"];

export default function Sidebar({ alerts }: { alerts: number }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { open, close } = useMobileNav();
  // null = sigue el criterio automático: General y la sección de la página actual.
  const [manual, setManual] = useState<Record<string, boolean>>({});

  const kept = new URLSearchParams(KEPT.flatMap((k) => (params.get(k) ? [[k, params.get(k)!]] : [])));
  const to = (href: string) => (kept.size > 0 ? `${href}?${kept}` : href);

  return (
    <>
      {open && <div className="ms-side-veil" onClick={close} aria-hidden />}
      <aside id="app-sidebar" className={`ms-side ${open ? "open" : ""}`}>
        <Link href={to("/")} className="ms-side-logo" aria-label="Media Suite, ir al Resumen">
          {/* <img> plano: los archivos de /public no reciben el basePath solos. */}
          <img src={`${BASE_PATH}/playout-logo-blanco.png`} alt="PlayOut Kids" width={99} height={38} />
          <span>
            Media
            <br />
            Suite
          </span>
        </Link>
        <nav className="sidebar-scroll" aria-label="Menú">
          {SECTIONS.map((s, i) => {
            const shown = manual[s.title] ?? (i === 0 || s.items.some((it) => it.href === pathname));
            return (
              <div key={s.title}>
                <button
                  type="button"
                  className="ms-side-sec"
                  aria-expanded={shown}
                  onClick={() => setManual((m) => ({ ...m, [s.title]: !shown }))}
                >
                  {s.platform && <PlatformChip platform={s.platform} size="s" />}
                  <span>{s.title}</span>
                  <Icon name="down" size={12} />
                </button>
                {shown &&
                  s.items.map((it) => (
                    <Link
                      key={it.href}
                      href={to(it.href)}
                      className={`ms-side-link ${pathname === it.href ? "on" : ""}`}
                      aria-current={pathname === it.href ? "page" : undefined}
                    >
                      {it.label}
                      {it.href === "/alertas" && alerts > 0 && <i title={`${alerts} pendientes`}>{alerts}</i>}
                      <Pending />
                    </Link>
                  ))}
              </div>
            );
          })}
        </nav>
        {/* El selector de suites es del ERP, fuera de /media. */}
        <a href="/main-menu" className="ms-side-link ms-side-back">
          <Icon name="left" size={13} />
          Volver a suites
        </a>
      </aside>
    </>
  );
}

/** Barra de carga mientras llega la página que se eligió. */
function Pending() {
  const { pending } = useLinkStatus();
  useEffect(() => {
    if (!pending) return;
    document.documentElement.classList.add("ms-busy");
    return () => document.documentElement.classList.remove("ms-busy");
  }, [pending]);
  return null;
}
