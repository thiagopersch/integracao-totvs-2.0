import { z } from "zod";
import { nameSchema } from "@/lib/validators";

export const createDepartmentSchema = z.object({
  name: nameSchema("Nome"),
  description: z.string().max(500, "Descrição deve ter no máximo 500 caracteres").optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida").default("#f59e0b"),
  clientIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um cliente"),
  /** Empty = available in every branch of the client. */
  branchIds: z.array(z.string().min(1)).default([]),
  requesterIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um solicitante"),
});

export const updateDepartmentSchema = z.object({
  name: nameSchema("Nome").optional(),
  description: z.string().max(500, "Descrição deve ter no máximo 500 caracteres").optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida").optional(),
  clientIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um cliente"),
  /** Absent keeps the saved branches (clients that predate filiais); empty = every branch. */
  branchIds: z.array(z.string().min(1)).optional(),
  requesterIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um solicitante"),
});

export type CreateDepartmentInput = z.output<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.output<typeof updateDepartmentSchema>;
