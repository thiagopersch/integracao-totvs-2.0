import { z } from "zod";
import { tbcLinkProblem } from "@/lib/url-safety";

// The server sends the stored credentials to this link — only plain http(s) hosts (scheme-less
// "host:port/path" values are still accepted, as already stored ones may look like that).
const tbcLink = z
  .string()
  .min(1, "Link é obrigatório")
  .refine((v) => !/^(file|data|javascript|gopher|ftp|ws|wss|dict|ldap):/i.test(v.trim()) && (!v.includes("://") || /^https?:\/\//i.test(v.trim())), {
    message: "O link deve usar http:// ou https://",
  })
  // Cloud metadata / link-local targets are never a TOTVS server. Private ranges stay allowed: on-premise TBCs live there.
  .superRefine((v, ctx) => {
    const problem = tbcLinkProblem(v);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

/** A typed password is plain text; `enc:v1:` values are what the server itself stores (see lib/secret-box.ts). */
const typedPassword = (schema: z.ZodString) =>
  schema.refine((v) => !v.startsWith("enc:v1:"), { message: 'Senha inválida: não pode começar com "enc:v1:"' });

export const createTbcSchema = z.object({
  clientId: z.string().min(1, "Cliente é obrigatório"),
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres"),
  link: tbcLink,
  user: z.string().min(1, "Usuário é obrigatório"),
  password: typedPassword(z.string().min(1, "Senha é obrigatória")),
  notRequiredLicense: z.boolean().default(false),
  status: z.boolean().default(true),
});

export const updateTbcSchema = z.object({
  clientId: z.string().min(1, "Cliente é obrigatório").optional(),
  name: z.string().min(2, "Nome deve ter no mínimo 2 caracteres").optional(),
  link: tbcLink.optional(),
  user: z.string().min(1, "Usuário é obrigatório").optional(),
  password: typedPassword(z.string()).optional(),
  notRequiredLicense: z.boolean().optional(),
  status: z.boolean().optional(),
});

export type CreateTbcInput = z.output<typeof createTbcSchema>;
export type UpdateTbcInput = z.output<typeof updateTbcSchema>;
