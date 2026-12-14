import { z } from "zod";
import { nameSchema, emailSchema, phoneSchema } from "@/lib/validators";

export const createRequesterSchema = z.object({
  name: nameSchema("Nome"),
  email: emailSchema(false),
  phone: phoneSchema(false),
  status: z.coerce.boolean().default(true),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida").default("#0ea5e9"),
  clientIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um cliente"),
  /** Empty = available in every branch of the client. */
  branchIds: z.array(z.string().min(1)).default([]),
});

export const updateRequesterSchema = z.object({
  name: nameSchema("Nome").optional(),
  email: emailSchema(false),
  phone: phoneSchema(false),
  status: z.coerce.boolean().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida").optional(),
  clientIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um cliente"),
  /** Absent keeps the saved branches (clients that predate filiais); empty = every branch. */
  branchIds: z.array(z.string().min(1)).optional(),
});

export type CreateRequesterInput = z.output<typeof createRequesterSchema>;
export type UpdateRequesterInput = z.output<typeof updateRequesterSchema>;
