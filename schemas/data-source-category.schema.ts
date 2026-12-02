import { z } from "zod";

export const createDataSourceCategorySchema = z.object({
  name: z.string().trim().min(2, "Nome deve ter no mínimo 2 caracteres").max(100, "Máximo de 100 caracteres"),
  description: z.string().trim().max(500, "Máximo de 500 caracteres").optional(),
  status: z.boolean().default(true),
});

export const updateDataSourceCategorySchema = createDataSourceCategorySchema.partial();

export type CreateDataSourceCategoryInput = z.output<typeof createDataSourceCategorySchema>;
export type UpdateDataSourceCategoryInput = z.output<typeof updateDataSourceCategorySchema>;
