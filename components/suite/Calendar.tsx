"use client";

import { useState } from "react";
import { fmtDay, fmtRange, monthName, monthRange, todayMx } from "@/lib/period";
import Icon from "./Icon";

/** Calendario de un mes. `single` elige un día; si no, el primer clic marca el inicio y el segundo el final. */
export default function Calendar({
  from,
  to,
  single = false,
  onPick,
}: {
  from: string;
  to: string;
  single?: boolean;
  onPick: (from: string, to: string) => void;
}) {
  const today = todayMx();
  const [month, setMonth] = useState(`${(single ? from : to).slice(0, 7)}-01`);
  const [start, setStart] = useState<string | null>(null);
  const last = Number(monthRange(month).dateTo.slice(8));
  const blanks = (new Date(`${month}T12:00:00Z`).getUTCDay() + 6) % 7;
  const [a, b] = start ? [start, start] : [from, to];

  function pick(day: string) {
    if (single) onPick(day, day);
    else if (!start) setStart(day);
    else {
      onPick(day < start ? day : start, day < start ? start : day);
      setStart(null);
    }
  }

  return (
    <div>
      <div className="ms-cal-m">
        <button type="button" className="ms-btn ico" aria-label="Mes anterior" onClick={() => setMonth(monthRange(month, -1).dateFrom)}>
          <Icon name="left" />
        </button>
        {monthName(month)}
        <button
          type="button"
          className="ms-btn ico"
          aria-label="Mes siguiente"
          disabled={month.slice(0, 7) >= today.slice(0, 7)}
          onClick={() => setMonth(monthRange(month, 1).dateFrom)}
        >
          <Icon name="right" />
        </button>
      </div>
      <div className="ms-cal-g ms-num">
        {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
          <i key={i}>{d}</i>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <i key={`v${i}`} />
        ))}
        {Array.from({ length: last }, (_, i) => {
          const day = `${month.slice(0, 8)}${String(i + 1).padStart(2, "0")}`;
          const edge = day === a || (day === b && !single);
          return (
            <button
              key={day}
              type="button"
              disabled={day > today}
              className={edge ? "ex" : !single && day > a && day < b ? "in" : ""}
              onClick={() => pick(day)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="ms-cal-p">
        {single ? "Elige el primer día con el que se compara" : start ? `${fmtDay(start)} – elige el final` : fmtRange(from, to)}
      </p>
    </div>
  );
}
