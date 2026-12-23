/** Cómo se dice cada regla del motor en la página de Alertas. Sin dependencias de servidor. */
export type AlertKind = "bad" | "warn" | "good";

/** Lo que alguien ya atendió no vuelve a salir hasta pasados estos días, aunque la sincronización lo detecte otra vez. */
export const QUIET_DAYS = 7;

export interface Rule {
  tag: string;
  kind: AlertKind;
  title: string;
  todo: string;
}

const COSTLY = "Baja el presupuesto o páusala mientras cambias la oferta, el público o el creativo. Compárala con la campaña del mismo tipo que trae contactos más baratos.";
const GROW = "Sube el presupuesto poco a poco, 20 % por semana, y vigila que el costo no suba.";

export const RULES: Record<string, Rule> = {
  high_spend_no_purchases: { tag: "Sin ventas", kind: "bad", title: "Gasto sin ventas registradas", todo: "Revisa que el sitio o el catálogo registren las compras. Si ya las registran, páusala y cambia la oferta." },
  high_spend_no_results: { tag: "Sin contactos", kind: "bad", title: "Gasto sin contactos", todo: "Prueba el formulario o el WhatsApp del anuncio como si fueras cliente. Si funcionan, páusala y cambia el público." },
  high_spend_no_clicks: { tag: "Sin clics", kind: "bad", title: "Gasto sin clics", todo: "Revisa que la liga del anuncio abra. Si abre, páusala y cambia el creativo." },
  low_roas: { tag: "Retorno bajo", kind: "bad", title: "Retorno por debajo del mínimo", todo: "Revisa que se registre el valor de cada venta. Si ya se registra, baja el presupuesto y cambia creativos u oferta." },
  high_cpa: { tag: "Costo alto", kind: "bad", title: "Costo por contacto alto", todo: COSTLY },
  high_cpl: { tag: "Costo alto", kind: "bad", title: "Costo por contacto alto", todo: COSTLY },
  high_cpc: { tag: "Clic caro", kind: "warn", title: "Costo por clic alto", todo: "Revisa la puja y el público: hay campañas que consiguen el mismo clic más barato." },
  low_ctr: { tag: "Poco interés", kind: "warn", title: "Pocos clics para lo que se muestra", todo: "Cambia la imagen o el primer segundo del video, y prueba otro título." },
  high_frequency: { tag: "Muy visto", kind: "warn", title: "La misma gente lo ve demasiado", todo: "Renueva el creativo o amplía el público." },
  top_performer: { tag: "Oportunidad", kind: "good", title: "Retorno arriba del promedio", todo: GROW },
  top_cpl: { tag: "Oportunidad", kind: "good", title: "Costo por contacto muy bajo", todo: GROW },
  top_cpc: { tag: "Oportunidad", kind: "good", title: "Costo por clic muy bajo", todo: GROW },
  bn_sustained_roas: { tag: "Oportunidad", kind: "good", title: "Tres días con buen retorno", todo: GROW },
  bn_pace_ahead: { tag: "Ritmo rápido", kind: "good", title: "Se acaba el presupuesto antes del mediodía", todo: "Si trae contactos a buen costo, súbele el presupuesto para que alcance el día." },
  bn_sustained_cpa: { tag: "Costo alto", kind: "bad", title: "Tres días con costo alto", todo: COSTLY },
  bn_no_conversions: { tag: "Sin contactos", kind: "bad", title: "Una semana sin contactos", todo: "Baja su presupuesto y pásalo a la campaña que trae contactos más baratos." },
  bn_below_target: { tag: "Oportunidad", kind: "good", title: "Merece más presupuesto", todo: GROW },
  bn_above_target: { tag: "De más", kind: "warn", title: "Tiene más presupuesto del que rinde", todo: "Bájalo y pasa la diferencia a una campaña que rinda más." },
  bn_forecast_overspend: { tag: "Se pasa", kind: "warn", title: "Va a gastar de más este mes", todo: "Baja el presupuesto diario para cerrar el mes en lo planeado." },
  bn_forecast_underspend: { tag: "Le sobra", kind: "good", title: "No va a usar todo su presupuesto", todo: "Súbelo si rinde bien, o pasa lo que sobra a otra campaña." },
};

export const FALLBACK: Rule = { tag: "Revisar", kind: "warn", title: "Revisar", todo: "Abre la campaña en el editor y revisa sus números." };

/** Lo que se vigila en cada sincronización, para la lista de la página. */
export const WATCHED: Array<[string, string]> = [
  ["Gasto sin contactos", "Desde $300"],
  ["Costo por contacto", "Más de 1.5 veces el promedio"],
  ["Retorno en ventas", "Menos de $1.50 por peso"],
  ["CTR con 5,000 impresiones", "Menos de 0.5\u00a0%"],
  ["Veces que lo ve la misma persona", "Más de 4"],
];
