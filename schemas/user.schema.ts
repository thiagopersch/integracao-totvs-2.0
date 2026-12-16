import { z } from "zod"
import { passwordSchema } from "@/lib/validators"

/** Saved in lowercase, so the same address can't be registered twice in different spellings. */
const userEmail = z.string().trim().toLowerCase().email("E-mail inválido")
/** Clients the user may access. Absent = leave the current access untouched. */
const clientIds = z.array(z.string()).optional()
/** Branches the user is restricted to inside the released clients. A client with none selected means
 *  "every branch of that client". Absent = leave the current branch access untouched. */
const branchIds = z.array(z.string()).optional()
/** Custom roles added on top of the profile's system role (the user holds the union of all their
 *  permissions). Absent = leave the current ones untouched. */
const extraRoleIds = z.array(z.string()).optional()

export const createUserSchema = z.object({
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres"),
  email: userEmail,
  password: passwordSchema(true),
  role: z.enum(["ADMIN", "MANAGER", "USER"]),
  status: z.boolean().default(true),
  changePassword: z.boolean().optional(),
  clientIds,
  branchIds,
  extraRoleIds,
})

export const updateUserSchema = z.object({
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres").optional(),
  email: userEmail.optional(),
  role: z.enum(["ADMIN", "MANAGER", "USER"]).optional(),
  status: z.boolean().optional(),
  changePassword: z.boolean().optional(),
  clientIds,
  branchIds,
  extraRoleIds,
})

export type CreateUserInput = z.infer<typeof createUserSchema>
export type UpdateUserInput = z.infer<typeof updateUserSchema>
