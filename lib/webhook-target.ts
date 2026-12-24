/** Only Slack and Microsoft (Teams / Power Automate) addresses: the server must not call arbitrary hosts. */
const ALLOWED_HOSTS = [/^hooks\.slack\.com$/, /\.webhook\.office\.com$/, /\.logic\.azure\.com$/, /\.api\.powerplatform\.com$/]

export function isAllowedWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === "https:" && !url.port && ALLOWED_HOSTS.some((host) => host.test(url.hostname))
  } catch {
    return false
  }
}

export function webhookPayload(url: string, title: string, body: string) {
  if (new URL(url).hostname === "hooks.slack.com") return { text: `*${title}*\n${body}` }
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          type: "AdaptiveCard",
          version: "1.4",
          body: [
            { type: "TextBlock", weight: "bolder", wrap: true, text: title },
            { type: "TextBlock", wrap: true, text: body },
          ],
        },
      },
    ],
  }
}
