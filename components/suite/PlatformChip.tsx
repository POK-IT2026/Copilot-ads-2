import { BASE_PATH } from "@/lib/api-fetch";
import { PLATFORM_INFO, type PlatformKey } from "@/lib/platforms";

/** Logo de la plataforma. Los archivos salen de SVG Logos (dominio público, CC0). */
export default function PlatformChip({ platform, size = "" }: { platform: PlatformKey; size?: "" | "s" | "l" }) {
  const { name } = PLATFORM_INFO[platform];
  return (
    <span className={`ms-logo ${size}`} title={name}>
      {/* <img> plano: los archivos de /public no reciben el basePath solos. */}
      <img src={`${BASE_PATH}/logos/${platform}.svg`} alt={name} />
    </span>
  );
}

/** Logo y nombre, para filtros y pestañas. */
export function PlatformName({ platform }: { platform: PlatformKey }) {
  return (
    <span className="ms-plat-tx">
      <span className="ms-logo s" aria-hidden>
        <img src={`${BASE_PATH}/logos/${platform}.svg`} alt="" />
      </span>
      {PLATFORM_INFO[platform].name}
    </span>
  );
}
