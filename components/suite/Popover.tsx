"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Icon from "./Icon";

/** Botón de filtro con su panel. Se cierra con Esc o al dar clic fuera. */
export default function Popover({
  label,
  className = "ms-f",
  title,
  caret = true,
  children,
}: {
  label: ReactNode;
  className?: string;
  title?: string;
  caret?: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open && panel.current) {
      const box = wrap.current!.getBoundingClientRect();
      setRight(box.left + panel.current.offsetWidth > window.innerWidth - 12);
    }
  }, [open]);

  return (
    <div className="ms-w" ref={wrap}>
      <button type="button" className={className} title={title} aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
        {caret && <Icon name="down" size={13} />}
      </button>
      {open && (
        <div className={`ms-pop ${right ? "der" : ""}`} ref={panel}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

export function Options<T extends string>({
  options,
  value,
  onPick,
}: {
  options: Array<{ key: T; label: ReactNode }>;
  value: T;
  onPick: (key: T) => void;
}) {
  return (
    <>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          className={`ms-opt ${o.key === value ? "on" : ""}`}
          aria-pressed={o.key === value}
          onClick={() => onPick(o.key)}
        >
          {o.label}
        </button>
      ))}
    </>
  );
}
