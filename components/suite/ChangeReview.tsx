import { PLATFORM_INFO, type PlatformKey } from "@/lib/platforms";
import ChangeLines from "./ChangeLines";
import type { useChange } from "./useChange";

/** Paso de confirmación compartido por el Editor y el Simulador. */
export default function ChangeReview({ change, platform }: { change: ReturnType<typeof useChange>; platform: PlatformKey }) {
  const name = PLATFORM_INFO[platform].name;
  return (
    <>
      <ChangeLines lines={change.lines} />
      {change.phase !== "done" &&
        change.warnings.map((w) => (
          <p key={w} className="ms-tag warn" style={{ whiteSpace: "normal", padding: "8px 12px" }}>
            {w}
          </p>
        ))}
      <p className="ms-mut">
        {change.phase === "done"
          ? `El cambio ya está en ${name} y quedó en el historial del editor.`
          : `Se aplica en la cuenta real de ${name} en cuanto confirmes y queda en el historial.`}
      </p>
    </>
  );
}
