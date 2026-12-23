"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Lista que llena su tarjeta: los renglones que no caben completos no se
 * pintan, en lugar de cortarse o desplazarse. `keep` es el que nunca se quita.
 */
export default function FitList({ className = "ms-list", keep = 0, children }: { className?: string; keep?: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current!;
    let height = -1;
    const fit = () => {
      const items = [...el.children] as HTMLElement[];
      items.forEach((i) => (i.style.display = ""));
      for (let n = items.length - 1; n > 0 && el.scrollHeight > el.clientHeight + 1; n--) if (n !== keep) items[n].style.display = "none";
      height = el.clientHeight;
    };
    fit();
    const ro = new ResizeObserver(() => el.clientHeight !== height && fit());
    ro.observe(el);
    return () => ro.disconnect();
  });

  return (
    <div className={className} ref={box} style={{ overflow: "hidden" }}>
      {children}
    </div>
  );
}
