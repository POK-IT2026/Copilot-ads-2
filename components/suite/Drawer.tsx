"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { PlatformKey } from "@/lib/platforms";
import PlatformChip from "./PlatformChip";

/** Cajón lateral: detalle, edición y confirmaciones. Se cierra con ×, Esc o clic fuera, salvo mientras aplica. */
export default function Drawer({
  title,
  subtitle,
  platform,
  wide,
  busy,
  onClose,
  footer,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  platform?: PlatformKey;
  wide?: boolean;
  busy?: boolean;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const locked = useRef(false);
  useEffect(() => {
    close.current = onClose;
    locked.current = Boolean(busy);
  });

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !locked.current) close.current();
      if (e.key !== "Tab" || !box.current) return;
      const items = box.current.querySelectorAll<HTMLElement>(
        "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)"
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);

  return createPortal(
    <>
      <div className="ms-veil" onClick={() => !busy && onClose()} aria-hidden />
      <div
        ref={box}
        className={`ms-drawer ${wide ? "ancho" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={{ outline: 0 }}
      >
        <div className="ms-drawer-h">
          {platform && <PlatformChip platform={platform} />}
          <div style={{ minWidth: 0 }}>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="ms-close" aria-label="Cerrar" disabled={busy} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="ms-drawer-b">{children}</div>
        {footer && <div className="ms-drawer-f">{footer}</div>}
      </div>
    </>,
    document.body
  );
}
