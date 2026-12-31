import { z } from "zod"

const name = z.string().trim().min(1, "Informe um nome para o canal").max(120)
const origem = z.coerce.number({ message: "Informe a origem/canal (número)" }).int("A origem deve ser um número inteiro").positive("A origem deve ser maior que zero").max(2_147_483_647)

export const createRubeusCrmChannelSchema = z.object({
  clientId: z.string().uuid("Cliente inválido"),
  branchId: z.string().uuid("Filial inválida").nullish(),
  crmId: z.string().uuid("CRM inválido").nullish(),
  name,
  origem,
  // Trimmed: pasted tokens often carry a trailing newline.
  token: z.string().trim().min(8, "Informe o token do canal").max(500),
  isActive: z.boolean().default(true),
})

/** Editing keeps the saved token unless a new one is typed — the saved one is never sent to the form. */
export const updateRubeusCrmChannelSchema = z.object({
  branchId: z.string().uuid("Filial inválida").nullish(),
  crmId: z.string().uuid("CRM inválido").nullish(),
  name,
  origem,
  token: z.string().trim().max(500).optional(),
  isActive: z.boolean().default(true),
})

/** The reveal asks for the logged user's own e-mail and password again. */
export const revealRubeusCrmTokenSchema = z.object({
  email: z.string().trim().min(1, "Informe seu e-mail").max(254),
  password: z.string().min(1, "Informe sua senha").max(200),
})

export type CreateRubeusCrmChannelInput = z.output<typeof createRubeusCrmChannelSchema>
export type UpdateRubeusCrmChannelInput = z.output<typeof updateRubeusCrmChannelSchema>
