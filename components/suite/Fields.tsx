"use client";

import { useState, type ReactNode } from "react";

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="ms-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** "9,900.50" → 9900.5; vacío → null; texto que no es número → NaN. */
export function parseNumber(text: string): number | null {
  const t = text.replace(/[$,\s]/g, "");
  return t === "" ? null : Number(t);
}

const pretty = (text: string) => {
  const n = parseNumber(text);
  return n === null || Number.isNaN(n) ? text : n.toLocaleString("es-MX", { maximumFractionDigits: 2 });
};

/** Campo numérico con separador de miles al salir. El valor vive como texto en quien lo usa. */
export function NumberInput({
  value,
  onChange,
  prefix,
  suffix,
  placeholder,
  label,
  disabled,
}: {
  value: string;
  onChange: (text: string) => void;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
  label: string;
  disabled?: boolean;
}) {
  // null = sin foco. Al entrar no cambia lo escrito: si cambiara, se perdería la selección y lo nuevo se pegaría a lo viejo.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className={`ms-in ${disabled ? "ro" : ""}`}>
      {prefix && <i>{prefix}</i>}
      <input
        inputMode="decimal"
        aria-label={label}
        className="ms-num"
        value={draft ?? pretty(value)}
        placeholder={placeholder}
        disabled={disabled}
        onFocus={() => setDraft(pretty(value))}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(e.target.value);
        }}
      />
      {suffix && <i>{suffix}</i>}
    </div>
  );
}
