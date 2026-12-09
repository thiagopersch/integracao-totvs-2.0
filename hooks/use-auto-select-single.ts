import { useEffect, useEffectEvent } from "react"

/** Fills a form select that has nothing chosen and a single option to choose from. */
export function useAutoSelectSingle({
  enabled,
  value,
  options,
  onSelect,
}: {
  enabled: boolean
  value: string | null | undefined
  options: readonly string[]
  onSelect: (value: string) => void
}) {
  const only = enabled && !value && options.length === 1 ? options[0] : null
  // Callers pass inline callbacks: read the latest one without re-running the effect on each render.
  const select = useEffectEvent(onSelect)

  useEffect(() => {
    if (only) select(only)
    // `value` is a dependency so a form reset that empties the field fills it again.
  }, [only, value])
}
