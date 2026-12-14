import { z } from "zod";
import { nameSchema } from "@/lib/validators";

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida");

export const createBranchSchema = z.object({
  clientId: z.string().min(1, "Cliente é obrigatório"),
  name: nameSchema("Nome"),
  code: z.string().trim().max(30, "Código deve ter no máximo 30 caracteres").optional(),
  color: colorSchema.default("#6366f1"),
  status: z.coerce.boolean().default(true),
});

/** The client of a branch never changes: its demands, setores and solicitantes are tied to it. */
export const updateBranchSchema = createBranchSchema;

export type CreateBranchInput = z.output<typeof createBranchSchema>;
export type UpdateBranchInput = z.output<typeof updateBranchSchema>;
