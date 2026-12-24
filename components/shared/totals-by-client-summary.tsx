import { ColorBadge } from "@/components/shared/color-badge";
import { formatHours } from "@/lib/contract-usage"

type Totals = { clientId: string; clientName: string; clientColor: string; hours: number }[];

export function TotalsByClientSummary({ totals }: { totals: Totals }) {
  if (totals.length === 0) return null;

  const grandTotal = totals.reduce((acc, t) => acc + t.hours, 0);

  return (
    <div className="rounded-xl bg-muted p-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground">Total de horas por cliente (filtro atual)</p>
      <div className="flex flex-wrap gap-2">
        {totals.map((t) => (
          <ColorBadge key={t.clientId} color={t.clientColor} solid label={`${t.clientName}: ${formatHours(t.hours)}`} />
        ))}
        <span className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs">
          Total: <span className="font-medium">{formatHours(grandTotal)}</span>
        </span>
      </div>
    </div>
  );
}
