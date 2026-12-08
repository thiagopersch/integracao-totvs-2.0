import type { AiChatMessage } from "./types"

/** Limits shared by the client, which trims what it sends, and the action, which validates it. */
export const MAX_MESSAGES = 20
export const MAX_MESSAGE_CHARS = 60_000
const MAX_PAST_CHARS = 20_000

interface PendingCard {
  tempId: string
  entity: string
  values: Record<string, string>
}

/**
 * The history sent to the model: the latest turns only, plus — on the new message — the cards as they
 * are on screen, so the user's edits and discards are not undone by the next answer.
 */
export function buildHistory(chat: AiChatMessage[], pending: PendingCard[], hadCards: boolean): AiChatMessage[] {
  const recent = chat.slice(-MAX_MESSAGES)
  const state = hadCards
    ? `\n\n[Cards pendentes na tela agora — fonte da verdade, já com as edições do usuário; o que não está aqui foi descartado ou já criado: ${JSON.stringify(
        pending.map(({ tempId, entity, values }) => ({
          tempId,
          entity,
          fields: Object.fromEntries(Object.entries(values).filter(([, v]) => v)),
        }))
      )}]`
    : ""
  return recent.map((m, i) => ({
    role: m.role,
    content:
      i === recent.length - 1
        ? `${m.content}${state}`.slice(0, MAX_MESSAGE_CHARS)
        : m.content.slice(0, MAX_PAST_CHARS),
  }))
}

/** Appends the searched documentation pages to the answer, as markdown links. */
export function withSources(reply: string, sources: { title: string; link: string }[]): string {
  const links = sources
    .filter((s) => /^https?:\/\//i.test(s.link))
    .slice(0, 5)
    .map((s) => `- [${s.title.replace(/[[\]]/g, "")}](${s.link.replace(/\)/g, "%29")})`)
  return links.length ? `${reply}\n\n**Fontes consultadas**\n${links.join("\n")}` : reply
}
