"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Cuántos renglones caben en lo que queda de pantalla, para paginar en lugar
 * de desplazar. `box` es la tarjeta de la tabla: puede medir de su posición al
 * final de la página. `reserve` es lo que no son renglones (encabezado, total,
 * páginas) y `below`, lo que va debajo de los renglones y cambia de alto. `focus`
 * es el renglón que debe verse al abrir.
 */
export function usePages(total: number, rowHeight: number, reserve: number, { min = 4, focus = 0, below = "" } = {}) {
  const box = useRef<HTMLElement>(null);
  const [{ size, free }, setFit] = useState({ size: 10, free: 0 });
  const [page, setPage] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    const main = el?.closest<HTMLElement>(".ms-page");
    if (!el || !main) return;
    const measure = () => {
      const free = main.parentElement!.getBoundingClientRect().bottom - el.getBoundingClientRect().top - 16 - reserve - (below ? (el.querySelector<HTMLElement>(below)?.offsetHeight ?? 0) : 0);
      setFit({ size: Math.max(min, Math.floor(free / rowHeight)), free });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main.parentElement!);
    return () => ro.disconnect();
  }, [rowHeight, reserve, min, below]);

  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(page ?? Math.floor(focus / size), pages - 1);
  const from = current * size;
  const to = Math.min(total, from + size);
  // Con pocos renglones se estiran un poco, para no dejar media pantalla en blanco.
  const height = Math.round(Math.min(rowHeight * 1.24, Math.max(rowHeight, free / Math.max(1, to - from))));
  return { box, size, pages, page: current, setPage, from, to, height };
}
