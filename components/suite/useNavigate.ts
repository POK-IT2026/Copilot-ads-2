"use client";

import { useCallback, useEffect, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Barra de carga y atenuado mientras el servidor responde (.ms-busy en suite.css). */
function useBusy(pending: boolean) {
  useEffect(() => {
    if (!pending) return;
    document.documentElement.classList.add("ms-busy");
    return () => document.documentElement.classList.remove("ms-busy");
  }, [pending]);
}

/** Cambia parámetros de la URL (undefined los quita) sin perder los demás. */
export function useNavigate() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  useBusy(pending);

  const go = useCallback(
    (patch: Record<string, string | undefined>, to = pathname) => {
      const next = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      const qs = next.toString();
      start(() => router.push(qs ? `${to}?${qs}` : to, { scroll: false }));
    },
    [params, pathname, router]
  );
  const refresh = useCallback(() => start(() => router.refresh()), [router]);
  return { go, refresh, pending };
}
