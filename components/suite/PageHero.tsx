import type { ReactNode } from "react";
import { MobileNavToggle } from "@/components/MobileNav";
import type { PlatformKey } from "@/lib/platforms";
import { getSyncStatus } from "@/lib/syncStatus";
import PlatformChip from "./PlatformChip";
import SyncPill from "./SyncPill";

/** Encabezado único de la suite: el título es el nombre del menú y sale una sola vez. */
export default function PageHero({
  title,
  subtitle,
  platform,
  actions,
}: {
  title: string;
  subtitle: string;
  platform?: PlatformKey;
  actions?: ReactNode;
}) {
  return (
    <header className="ms-card ms-hero">
      <MobileNavToggle />
      <div className="ms-hero-tx">
        <h1>
          {platform && <PlatformChip platform={platform} />}
          <em>{title}</em>
        </h1>
        <p title={subtitle}>{subtitle}</p>
      </div>
      <div className="ms-hero-ac">
        <SyncPill status={getSyncStatus()} />
        {actions}
      </div>
    </header>
  );
}
