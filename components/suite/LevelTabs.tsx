"use client";

import { usePathname } from "next/navigation";
import { useNavigate } from "./useNavigate";

/** Pestañas entre campañas, conjuntos y anuncios, sin perder el periodo elegido. */
export default function LevelTabs({ tabs }: { tabs: Array<{ href: string; label: string }> }) {
  const pathname = usePathname();
  const { go } = useNavigate();
  return (
    <nav className="ms-tabs" aria-label="Nivel">
      {tabs.map((t) => (
        <button
          key={t.href}
          type="button"
          className={pathname === t.href ? "on" : ""}
          aria-current={pathname === t.href ? "page" : undefined}
          onClick={() => go({}, t.href)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
