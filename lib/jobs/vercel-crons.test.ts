import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { CRON_TASKS, MINUTE_TASKS, TICK } from "@/lib/jobs/cron"

/** vercel.json is what actually fires the ticks in production: it must list every CRON_TASKS entry, same cron. */
describe("vercel.json crons", () => {
  const config = JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8")) as {
    crons?: { path: string; schedule: string }[]
  }

  it("cobre todas as tarefas periódicas com a mesma expressão", () => {
    const declared = new Map((config.crons ?? []).map((c) => [c.path, c.schedule]))
    expect(declared.get(`/api/cron/${TICK}`)).toBe("* * * * *")
    for (const [task, def] of Object.entries(CRON_TASKS)) {
      // The every-minute ones share the tick: declaring them too would run them twice.
      if ((MINUTE_TASKS as string[]).includes(task)) {
        expect(declared.has(`/api/cron/${task}`), task).toBe(false)
        continue
      }
      expect(declared.get(`/api/cron/${task}`), task).toBe(def.cron)
    }
  })

  it("não declara tarefas desconhecidas", () => {
    for (const { path } of config.crons ?? []) {
      expect([...Object.keys(CRON_TASKS), TICK]).toContain(path.replace("/api/cron/", ""))
    }
  })
})
