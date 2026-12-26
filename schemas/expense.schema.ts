import { z } from "zod";

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mês inválido");

const dateSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Data inválida");

export const createExpenseSchema = z.object({
  category: z.string().trim().min(1, "Categoria é obrigatória").max(60, "Categoria deve ter no máximo 60 caracteres"),
  description: z.string().trim().min(1, "Descrição é obrigatória").max(200, "Descrição deve ter no máximo 200 caracteres"),
  amount: z.coerce.number().min(0.01, "Valor deve ser maior que zero").max(100_000_000, "Valor muito alto"),
  period: periodSchema,
  supplier: z.string().trim().max(120, "Fornecedor deve ter no máximo 120 caracteres").nullable().optional(),
  notes: z.string().trim().max(2000, "Observações devem ter no máximo 2000 caracteres").nullable().optional(),
  dueDate: dateSchema.nullable().optional(),
  /** Day it was paid; null = still to pay. */
  paidAt: dateSchema.nullable().optional(),
  reimbursable: z.boolean().optional(),
  recurring: z.boolean().optional(),
  /** Empty = despesa geral (não vinculada a um cliente). */
  clientId: z.string().min(1).nullable().optional(),
  projectId: z.string().min(1).nullable().optional(),
});

export const updateExpenseSchema = createExpenseSchema.partial();

export type CreateExpenseInput = z.output<typeof createExpenseSchema>;
export type UpdateExpenseInput = z.output<typeof updateExpenseSchema>;
