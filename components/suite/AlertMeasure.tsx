"use client";

import { useEffect, useState } from "react";
import type { AlertItem } from "@/lib/alerts";
import { fmtCount, fmtMoney, fmtPesos } from "@/lib/format";
import { NumberInput, parseNumber } from "./Fields";
import FitList from "./FitList";

const KEY = "ms.valor-por-contacto";
const EXAMPLE = { sale: "50000", rate: "4" };

/** Google no sabe cuánto vale un contacto: cuánto ponerle, qué regresaría cada campaña con ese valor y dónde se pone. */
export default function AlertMeasure({ campaigns }: { campaigns: AlertItem[] }) {
  const [values, setValues] = useState(EXAMPLE);
  const [own, setOwn] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as typeof EXAMPLE | null;
      if (saved?.sale && saved.rate) {
        setValues(saved);
        setOwn(true);
      }
    } catch {
      // Sin almacenamiento en el navegador se empieza con el ejemplo.
    }
  }, []);

  const change = (patch: Partial<typeof EXAMPLE>) => {
    const next = { ...values, ...patch };
    setValues(next);
    setOwn(true);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // No se guarda, pero la cuenta sigue funcionando.
    }
  };

  const worth = ((parseNumber(values.sale) ?? NaN) * (parseNumber(values.rate) ?? NaN)) / 100;
  const valid = Number.isFinite(worth) && worth > 0;
  return (
    <div className="ms-ev med">
      <div className="ms-bl">
        <div className="ms-bl-h">
          <b>Cuánto regresaría cada una</b>
          <span className="x">Con ese valor</span>
        </div>
        <FitList className="ms-parts cuatro ms-num">
          <div>
            <span>Campaña</span>
            <span>Gasto</span>
            <span>Contactos</span>
            <span>Por cada peso</span>
          </div>
          {campaigns.map((c) => (
            <div key={c.id}>
              <span title={c.name}>{c.name}</span>
              <span>{fmtPesos(c.figures?.spend)}</span>
              <span>{fmtCount(c.figures?.contacts)}</span>
              <b>{valid && c.figures && c.figures.spend > 0 ? fmtMoney((worth * c.figures.contacts) / c.figures.spend) : "—"}</b>
            </div>
          ))}
        </FitList>
      </div>
      <div className="ms-bl">
        <div className="ms-bl-h">
          <b>Cuánto ponerle</b>
          {!own && <span className="ms-tag warn x">Ejemplo: pon tus números</span>}
        </div>
        <div className="ms-calc">
          <label>
            Venta promedio
            <NumberInput label="Venta promedio" prefix="$" suffix="MXN" value={values.sale} onChange={(sale) => change({ sale })} />
          </label>
          <label>
            Compran de cada 100
            <NumberInput label="Cuántos compran de cada 100 contactos" suffix="contactos" value={values.rate} onChange={(rate) => change({ rate })} />
          </label>
          <div className="ms-num">
            Valor por contacto
            <b>{valid ? fmtPesos(worth) : "—"}</b>
          </div>
        </div>
      </div>
      <div className="ms-bl ms-steps">
        <div className="ms-bl-h">
          <b>Cómo se pone en Google Ads</b>
        </div>
        <ol>
          <li>Entra a Objetivos › Conversiones y abre la conversión de contacto.</li>
          <li>En Valor, elige usar el mismo valor para cada conversión y escribe el de arriba.</li>
          <li>Guarda. Desde ese día el retorno ya sale con ventas; lo anterior se queda como está.</li>
        </ol>
      </div>
    </div>
  );
}
