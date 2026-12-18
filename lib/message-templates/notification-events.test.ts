import { describe, expect, it } from "vitest"
import { NOTIFICATION_TYPES } from "@/lib/notification-types"
import { blockTreeSchema } from "./block-schema"
import { defaultTemplate } from "./defaults"
import { eventForNotificationType, MESSAGE_EVENTS, MESSAGE_EVENT_DESCRIPTIONS, MESSAGE_EVENT_LABELS } from "./events"
import { extractVariableKeys } from "./interpolate"
import { flattenVariables, variableGroupsForEvent } from "./variable-catalog"
import { buildNotificationVars } from "./vars-builder"

describe("eventos por tipo de notificação", () => {
  it("cada tipo de notificação tem seu próprio evento (só o consumo de contrato segue no Geral)", () => {
    const events = Object.values(NOTIFICATION_TYPES).map((type) => [type, eventForNotificationType(type)] as const)
    const general = events.filter(([, event]) => event === "GENERAL").map(([type]) => type)
    expect(general).toEqual([NOTIFICATION_TYPES.CONTRACT_USAGE_THRESHOLD])
    const specific = events.filter(([, event]) => event !== "GENERAL").map(([, event]) => event)
    expect(new Set(specific).size).toBe(specific.length)
  })

  it("todo evento tem rótulo, descrição e e-mail padrão válido", () => {
    for (const event of MESSAGE_EVENTS) {
      expect(MESSAGE_EVENT_LABELS[event], event).toBeTruthy()
      expect(MESSAGE_EVENT_DESCRIPTIONS[event], event).toBeTruthy()
      const d = defaultTemplate(event)
      expect(d.subject.trim(), event).not.toBe("")
      expect(blockTreeSchema.safeParse(d.content).success, event).toBe(true)
    }
  })

  it("o padrão de cada evento só usa variáveis que o evento oferece", () => {
    for (const event of MESSAGE_EVENTS) {
      const known = new Set(flattenVariables(variableGroupsForEvent(event)).map((f) => f.key))
      const d = defaultTemplate(event)
      for (const key of extractVariableKeys(d.subject + JSON.stringify(d.content) + d.whatsapp)) {
        expect(known, `${event}: ${key}`).toContain(key)
      }
    }
  })

  it("monta as variáveis de tarefa, login e link a partir dos dados da notificação", () => {
    const vars = buildNotificationVars({
      href: "/operations/projects/1?task=2",
      projectCode: "PRJ",
      projectName: "Matrícula",
      taskNumber: 7,
      taskTitle: "Ajustar fórmula",
      dueDate: "2026-10-15T00:00:00.000Z",
      loggedHours: 12,
      estimateHours: 10,
      email: "a@b.com",
      attempts: 5,
    })
    expect(vars).toMatchObject({
      taskCode: "PRJ-7",
      taskTitle: "Ajustar fórmula",
      projectName: "Matrícula",
      dueDate: "15/10/2026",
      loggedHours: "12h",
      estimateHours: "10h",
      loginEmail: "a@b.com",
      loginAttempts: "5",
    })
    expect(String(vars.notificationLink).endsWith("/operations/projects/1?task=2")).toBe(true)
  })

  it("deixa vazio o que a notificação não traz", () => {
    expect(buildNotificationVars(null)).toMatchObject({ taskCode: "", dueDate: "", loggedHours: "", loginEmail: "" })
  })
})
