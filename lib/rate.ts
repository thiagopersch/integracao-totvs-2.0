/** Success percentage with one decimal; never rounds up to 100 while something failed. */
export function successRate(calls: number, failures: number): number {
  if (calls <= 0) return 100
  const rate = Math.round(((calls - failures) / calls) * 1000) / 10
  return failures > 0 ? Math.min(rate, 99.9) : rate
}
