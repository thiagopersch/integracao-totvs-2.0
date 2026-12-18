import type { RubeusCrmChannelView } from "@/services/rubeus-crm-channel.service"

/** What the table holds: the token only as `tokenMask`. Dates arrive as `Date`s from the server action. */
export type ChannelRow = RubeusCrmChannelView

export const ACCESS_ACTION_LABELS: Record<string, string> = {
  CREATE: "Criação",
  UPDATE: "Alteração",
  REVEAL: "Token visualizado",
  REVEAL_DENIED: "Tentativa negada de ver o token",
  DELETE: "Exclusão",
}
