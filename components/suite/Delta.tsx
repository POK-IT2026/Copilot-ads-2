import { change } from "@/lib/metrics";

/** Cambio contra el periodo comparado: la flecha dice si subió, el color si conviene. */
export default function Delta({
  current,
  previous,
  better,
}: {
  current: number | null;
  previous: number | null | undefined;
  better: "up" | "down" | null;
}) {
  const c = change(current, previous ?? null, better);
  return c ? <span className={`ms-delta ms-num ${c.tone}`}>{c.text}</span> : null;
}
