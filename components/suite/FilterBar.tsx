"use client";

import type { ReactNode } from "react";
import { fmtDay, fmtRange, periodLabel, PERIOD_PRESETS, presetRange, type CompareKey, type Period } from "@/lib/period";
import { PLATFORM_INFO, PLATFORM_KEYS, type PlatformKey } from "@/lib/platforms";
import Calendar from "./Calendar";
import Icon from "./Icon";
import { PlatformName } from "./PlatformChip";
import Popover, { Options } from "./Popover";
import { useNavigate } from "./useNavigate";

const COMPARE: Array<{ key: CompareKey; label: string }> = [
  { key: "previous", label: "Periodo anterior" },
  { key: "month", label: "Mismos días del mes pasado" },
  { key: "custom", label: "Elegir fecha" },
  { key: "none", label: "Sin comparar" },
];

export default function FilterBar({
  period,
  platform,
  accounts = [],
  accountId,
  start,
  children,
  note,
  compare = true,
}: {
  period: Period;
  compare?: boolean;
  /** Muestra el filtro de plataforma; cada una abre su propio resumen. */
  platform?: PlatformKey | "all";
  accounts?: string[];
  accountId?: string;
  start?: ReactNode;
  children?: ReactNode;
  note?: string;
}) {
  const { go } = useNavigate();
  const compareLabel =
    period.compareKey === "custom" && period.compare
      ? `Desde ${fmtDay(period.compare.dateFrom)}`
      : COMPARE.find((c) => c.key === period.compareKey)!.label;

  return (
    <div className="ms-card ms-filters">
      {start && <div className="ms-w">{start}</div>}
      <Popover
        label={
          <>
            <Icon name="calendar" size={14} />
            <b>{periodLabel(period)}</b>
            <span className="ms-num ms-hide-2 ms-range-tx">{fmtRange(period.dateFrom, period.dateTo)}</span>
          </>
        }
      >
        {(close) => (
          <div className="ms-pop-cols">
            <div>
              {PERIOD_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  className={`ms-opt ${periodLabel(period) === p.label ? "on" : ""}`}
                  onClick={() => {
                    go({ ...presetRange(p.key) });
                    close();
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div>
              <Calendar
                from={period.dateFrom}
                to={period.dateTo}
                onPick={(dateFrom, dateTo) => {
                  go({ dateFrom, dateTo });
                  close();
                }}
              />
            </div>
          </div>
        )}
      </Popover>
      {compare && (
        <Popover
          label={
            <>
              <span>Contra</span>
              <b>{compareLabel}</b>
            </>
          }
        >
          {(close) => <CompareMenu period={period} go={go} close={close} />}
        </Popover>
      )}
      {platform && (
        <Popover
          className={`ms-f ${platform === "all" ? "" : "on"}`}
          label={
            <>
              <span className="ms-hide-2">Plataforma</span>
              <b>{platform === "all" ? "Todas" : <PlatformName platform={platform} />}</b>
            </>
          }
        >
          {(close) => (
            <Options
              value={platform}
              options={[
                { key: "all" as const, label: "Todas" },
                ...PLATFORM_KEYS.map((k) => ({ key: k, label: <PlatformName platform={k} /> })),
              ]}
              onPick={(k) => {
                go({ accountId: undefined }, k === "all" ? "/" : PLATFORM_INFO[k].home);
                close();
              }}
            />
          )}
        </Popover>
      )}
      {accounts.length > 1 && (
        <Popover
          label={
            <>
              <span>Cuenta</span>
              <b>{accountId}</b>
            </>
          }
        >
          {(close) => (
            <Options
              value={accountId ?? accounts[0]}
              options={accounts.map((a) => ({ key: a, label: a }))}
              onPick={(a) => {
                go({ accountId: a });
                close();
              }}
            />
          )}
        </Popover>
      )}
      {children}
      {note && (
        <span className="ms-filters-note ms-num ms-hide-1" title={note}>
          {note}
        </span>
      )}
    </div>
  );
}

function CompareMenu({
  period,
  go,
  close,
}: {
  period: Period;
  go: (patch: Record<string, string | undefined>) => void;
  close: () => void;
}) {
  const custom = period.compareKey === "custom";
  return (
    <div className={custom ? "ms-pop-cols" : ""}>
      <div>
        <Options
          value={period.compareKey}
          options={COMPARE}
          onPick={(key) => {
            go({
              comparePreset: key === "previous" ? undefined : key,
              compareFrom: key === "custom" ? period.compare?.dateFrom : undefined,
            });
            if (key !== "custom") close();
          }}
        />
      </div>
      {custom && period.compare && (
        <div>
          <Calendar
            single
            from={period.compare.dateFrom}
            to={period.compare.dateTo}
            onPick={(day) => {
              go({ comparePreset: "custom", compareFrom: day });
              close();
            }}
          />
        </div>
      )}
    </div>
  );
}
