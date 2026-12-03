import { z } from "zod";

/** http(s) link without embedded credentials. The server-side fetch re-validates the host (lib/url-safety.server.ts). */
export const dataSourceLinkSchema = z
  .string()
  .trim()
  .min(1, "Link é obrigatório")
  .max(2000, "Máximo de 2000 caracteres")
  .refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Informe uma URL http(s) válida, sem usuário ou senha");

export const createDataSourceSchema = z.object({
  categoryId: z.string().min(1, "Categoria é obrigatória"),
  title: z.string().trim().min(2, "Título deve ter no mínimo 2 caracteres").max(255, "Máximo de 255 caracteres"),
  link: dataSourceLinkSchema,
  origin: z.enum(["LINK", "MANUAL"]).default("LINK"),
  includeChildren: z.boolean().default(true),
  status: z.boolean().default(true),
});

export const updateDataSourceSchema = createDataSourceSchema.partial();

export type CreateDataSourceInput = z.output<typeof createDataSourceSchema>;
export type UpdateDataSourceInput = z.output<typeof updateDataSourceSchema>;
