/** Validity presets offered when creating or renewing a share link. */
export const SHARE_DURATIONS = [
  { key: "15m", label: "15 minutos", ms: 15 * 60_000 },
  { key: "30m", label: "30 minutos", ms: 30 * 60_000 },
  { key: "1h", label: "1 hora", ms: 60 * 60_000 },
  { key: "6h", label: "6 horas", ms: 6 * 60 * 60_000 },
  { key: "12h", label: "12 horas", ms: 12 * 60 * 60_000 },
  { key: "1w", label: "1 semana", ms: 7 * 24 * 60 * 60_000 },
  { key: "1M", label: "1 mês", ms: 30 * 24 * 60 * 60_000 },
  { key: "forever", label: "Para sempre", ms: null },
] as const;

export type ShareDurationKey = (typeof SHARE_DURATIONS)[number]["key"];
export const SHARE_DURATION_KEYS = SHARE_DURATIONS.map((d) => d.key) as [ShareDurationKey, ...ShareDurationKey[]];

export function getShareDuration(key: string) {
  return SHARE_DURATIONS.find((d) => d.key === key);
}

export function shareDurationLabel(key: string | null | undefined): string {
  return (key && getShareDuration(key)?.label) || "Personalizada";
}

/** Expiry instant for a preset counted from `now`; `null` = never expires. Unknown key → throws. */
export function expiresAtFor(key: string, now: Date = new Date()): Date | null {
  const duration = getShareDuration(key);
  if (!duration) throw new Error("Validade inválida");
  return duration.ms === null ? null : new Date(now.getTime() + duration.ms);
}
