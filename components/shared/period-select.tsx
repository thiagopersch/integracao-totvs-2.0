"use client";

import { useSyncExternalStore } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Period } from "@/lib/period";
import { appDayKey } from "@/lib/app-time";

const MONTH_LABELS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

type Props = {
  years: number[];
  monthsByYear: Record<number, number[]>;
  value: Period | null;
  onChange: (period: Period | null) => void;
};

const noSubscription = () => () => {};
/** `yyyy-MM` of today; read only in the browser, so the server render never depends on the clock. */
const currentMonthKey = () => appDayKey(new Date()).slice(0, 7);

export function PeriodSelect({ years, monthsByYear, value, onChange }: Props) {
  const today = useSyncExternalStore(noSubscription, currentMonthKey, () => null);
  const current = today ? { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) } : null;
  // The selected period is always listed, even when it has no records yet.
  const listedYears = value && !years.includes(value.year) ? [value.year, ...years].sort((a, b) => b - a) : years;
  const monthsOfYear = value ? (monthsByYear[value.year] ?? []) : [];
  const availableMonths =
    value?.month && !monthsOfYear.includes(value.month) ? [...monthsOfYear, value.month].sort((a, b) => a - b) : monthsOfYear;
  // The choice is remembered between visits, so say when what is on screen is not the current month.
  const stale = value && current && (value.year !== current.year || value.month !== current.month);

  return (
    <div className="grid grid-cols-2 items-center gap-2 max-md:w-full md:flex">
      <Select
        items={[{ value: "all", label: "Todos" }, ...listedYears.map((y) => ({ value: String(y), label: String(y) }))]}
        value={value ? String(value.year) : "all"}
        onValueChange={(v) => onChange(v === "all" || !v ? null : { year: Number(v) })}
      >
        <SelectTrigger className="md:w-[110px]">
          <SelectValue placeholder="Ano" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos</SelectItem>
          {listedYears.map((y) => (
            <SelectItem key={y} value={String(y)}>
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={[
          { value: "all", label: "Todos" },
          ...availableMonths.map((m) => ({ value: String(m), label: MONTH_LABELS[m - 1] })),
        ]}
        value={value?.month ? String(value.month) : "all"}
        onValueChange={(v) => {
          if (!value) return;
          onChange({ year: value.year, month: v === "all" || !v ? undefined : Number(v) });
        }}
        disabled={!value}
      >
        <SelectTrigger className="md:w-[140px]">
          <SelectValue placeholder="Mês" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos</SelectItem>
          {availableMonths.map((m) => (
            <SelectItem key={m} value={String(m)}>
              {MONTH_LABELS[m - 1]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {stale && (
        <button
          type="button"
          onClick={() => onChange(current)}
          className="col-span-2 min-h-11 text-left text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground md:min-h-0"
          title="O período escolhido fica salvo para a próxima visita"
        >
          Última seleção · ir para o mês atual
        </button>
      )}
    </div>
  );
}
