import { PLATFORM_INFO, type PlatformKey } from "@/lib/platforms";

export default function PlatformChip({ platform, small }: { platform: PlatformKey; small?: boolean }) {
  const p = PLATFORM_INFO[platform];
  return (
    <span className={`ms-chip ${platform} ${small ? "s" : ""}`} title={p.name}>
      <span aria-hidden>{p.letter}</span>
      <span className="sr-only">{p.name}</span>
    </span>
  );
}
