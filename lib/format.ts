export function fmtInt(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString("es-MX", { maximumFractionDigits: 0 });
}

export function fmtMoney(n: number | null | undefined): string {
  return (
    "$" +
    (n ?? 0).toLocaleString("es-MX", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function fmtDecimal(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString("es-MX", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// ---------- Rediseño (23-dic-2026): cifras como se leen en español ----------

/** Pesos sin centavos, para gasto. */
export function fmtPesos(n: number | null | undefined): string {
  return `${(n ?? 0) < 0 ? "−" : ""}$${Math.abs(n ?? 0).toLocaleString("es-MX", { maximumFractionDigits: 0 })}`;
}

/** "14.8 %" con espacio fijo. */
export function fmtPct(n: number | null | undefined, digits = 1): string {
  return `${(n ?? 0).toLocaleString("es-MX", { minimumFractionDigits: digits, maximumFractionDigits: digits })}\u00a0%`;
}

/** Contactos: enteros; Google reporta fracciones y solo se muestran si son pocas. */
export function fmtCount(n: number | null | undefined): string {
  const v = n ?? 0;
  return v.toLocaleString("es-MX", { maximumFractionDigits: v < 100 && !Number.isInteger(v) ? 1 : 0 });
}

/** Etiquetas de eje: "$2.5 mil", "1.3 M". */
export function fmtAxis(n: number, money: boolean): string {
  const one = (v: number) => v.toLocaleString("es-MX", { maximumFractionDigits: 1 });
  const text = n >= 1e6 ? `${one(n / 1e6)} M` : n >= 1e4 ? `${one(n / 1e3)} mil` : one(n);
  return money ? `$${text}` : text;
}
