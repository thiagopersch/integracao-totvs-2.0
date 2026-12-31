import { z } from "zod";
import { nameSchema } from "@/lib/validators";
import { crmHost, isAllowedRubeusUrl } from "@/lib/rubeus-account/url";

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida");

export const branchCrmSchema = z.object({
  /** Set when editing a saved CRM. */
  crmId: z.string().uuid().optional(),
  name: nameSchema("Nome do CRM"),
  link: z
    .string()
    .trim()
    .max(300)
    .refine((v) => isAllowedRubeusUrl(`https://${crmHost(v) ?? ""}`), "Informe um endereço da Rubeus (ex.: https://cliente.apprubeus.com.br)"),
  status: z.boolean().default(true),
});

export const createBranchSchema = z.object({
  clientId: z.string().min(1, "Cliente é obrigatório"),
  name: nameSchema("Nome"),
  code: z.string().trim().max(30, "Código deve ter no máximo 30 caracteres").optional(),
  color: colorSchema.default("#6366f1"),
  status: z.coerce.boolean().default(true),
  /** Absent = keep the saved ones (callers that don't edit them). */
  crms: z
    .array(branchCrmSchema)
    .max(20)
    .refine((crms) => new Set(crms.map((c) => c.name.toLowerCase())).size === crms.length, "Há CRMs com o mesmo nome")
    .optional(),
});

/** The client of a branch never changes: its demands, setores and solicitantes are tied to it. */
export const updateBranchSchema = createBranchSchema;

export type CreateBranchInput = z.output<typeof createBranchSchema>;
export type UpdateBranchInput = z.output<typeof updateBranchSchema>;
