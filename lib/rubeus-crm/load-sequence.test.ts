import { describe, expect, it } from "vitest"
import { runSequence, type StepState } from "./load-sequence"

describe("runSequence", () => {
  it("runs one step at a time, in order, reporting each state", async () => {
    const log: string[] = []
    let running = 0
    let max = 0
    const step = (id: string) => ({
      id,
      run: async () => {
        running++
        max = Math.max(max, running)
        await Promise.resolve()
        log.push(`run:${id}`)
        running--
      },
    })
    await runSequence([step("a"), step("b"), step("c")], { isCancelled: () => false, onState: (id, s) => log.push(`${id}:${s}`) })
    expect(max).toBe(1)
    expect(log).toEqual(["a:loading", "run:a", "a:done", "b:loading", "run:b", "b:done", "c:loading", "run:c", "c:done"])
  })

  it("a failing step is reported and the next still runs", async () => {
    const states: Record<string, StepState> = {}
    const errors: string[] = []
    await runSequence(
      [
        { id: "a", run: async () => { throw new Error("falhou") } },
        { id: "b", run: async () => undefined },
      ],
      { isCancelled: () => false, onState: (id, s, e) => { states[id] = s; if (e) errors.push(e) } }
    )
    expect(states).toEqual({ a: "error", b: "done" })
    expect(errors).toEqual(["falhou"])
  })

  it("stops between steps when cancelled", async () => {
    let cancelled = false
    const ran: string[] = []
    await runSequence(
      [
        { id: "a", run: async () => { ran.push("a"); cancelled = true } },
        { id: "b", run: async () => { ran.push("b") } },
      ],
      { isCancelled: () => cancelled, onState: () => undefined }
    )
    expect(ran).toEqual(["a"])
  })
})
