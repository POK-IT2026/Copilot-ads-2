"use client";

import { useState } from "react";
import type { EntityRow } from "@/lib/entities";
import type { Period } from "@/lib/period";
import EntityTable, { type Sort } from "./EntityTable";

export interface Ranking {
  key: string;
  label: string;
  rows: EntityRow[];
  sort: Sort;
  singular: string;
  context: string;
  empty: string;
}

/** Mejores resultados: los 10 primeros según lo que se quiera ver. */
export default function TopPage({
  rankings,
  average,
  period,
  accounts,
  accountId,
}: {
  rankings: Ranking[];
  average: number | null;
  period: Period;
  accounts: string[];
  accountId: string;
}) {
  const [key, setKey] = useState(rankings[0].key);
  const r = rankings.find((x) => x.key === key)!;
  return (
    <EntityTable
      key={key}
      rows={r.rows}
      singular={r.singular}
      contextLabel={r.context}
      average={average}
      accountId={accountId}
      accounts={accounts}
      period={period}
      initialSort={r.sort}
      hasStatus={false}
      rank
      emptyText={r.empty}
      tabs={
        <div className="ms-tabs" role="tablist">
          {rankings.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={x.key === key} className={x.key === key ? "on" : ""} onClick={() => setKey(x.key)}>
              {x.label}
            </button>
          ))}
        </div>
      }
    />
  );
}
