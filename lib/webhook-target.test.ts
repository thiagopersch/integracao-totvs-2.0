import { describe, expect, it } from "vitest"
import { isAllowedWebhookUrl, webhookPayload } from "./webhook-target"

describe("outbound webhook", () => {
  it("accepts only https Slack and Microsoft hosts", () => {
    expect(isAllowedWebhookUrl("https://hooks.slack.com/services/a/b/c")).toBe(true)
    expect(isAllowedWebhookUrl("https://empresa.webhook.office.com/webhookb2/x")).toBe(true)
    expect(isAllowedWebhookUrl("http://hooks.slack.com/x")).toBe(false)
    expect(isAllowedWebhookUrl("https://hooks.slack.com.evil.test/x")).toBe(false)
    expect(isAllowedWebhookUrl("https://127.0.0.1/x")).toBe(false)
  })

  it("speaks each provider's format", () => {
    expect(webhookPayload("https://hooks.slack.com/x", "T", "b")).toEqual({ text: "*T*\nb" })
    expect(webhookPayload("https://a.webhook.office.com/x", "T", "b")).toHaveProperty("attachments")
  })
})
