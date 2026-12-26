import { z } from "zod";

export const expenseCategorySchema = z.object({
  name: z.string().trim().min(1, "Nome é obrigatório").max(60, "Nome deve ter no máximo 60 caracteres"),
  description: z.string().trim().max(200, "Descrição deve ter no máximo 200 caracteres").nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida").default("#6366f1"),
  status: z.boolean().default(true),
});

export type ExpenseCategoryInput = z.output<typeof expenseCategorySchema>;
