export type StepState = "idle" | "loading" | "done" | "error"

export interface SequenceStep {
  id: string
  run: () => Promise<void>
}

/**
 * Runs the steps ONE AFTER ANOTHER (never together: the CRM is a client's production system), telling
 * the screen each step's state so it can show what already arrived. A step that fails is reported and
 * the next one still runs; `isCancelled` stops the sequence between steps (page left, contact changed).
 */
export async function runSequence(
  steps: SequenceStep[],
  hooks: { isCancelled: () => boolean; onState: (id: string, state: StepState, error?: string) => void }
): Promise<void> {
  for (const step of steps) {
    if (hooks.isCancelled()) return
    hooks.onState(step.id, "loading")
    try {
      await step.run()
      if (hooks.isCancelled()) return
      hooks.onState(step.id, "done")
    } catch (e) {
      if (hooks.isCancelled()) return
      hooks.onState(step.id, "error", e instanceof Error ? e.message : "Falha na consulta")
    }
  }
}
