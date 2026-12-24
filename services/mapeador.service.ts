import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { assertClientAllowed } from "@/lib/client-access";
import { grantedRecordIds, isAdminScope } from "@/lib/record-access";
import type { RequestContext } from "@/lib/tenant";
import { MAPEADOR_RUBEUS_TEMPLATES, getMapeadorTemplate } from "@/lib/mapeador/templates";
import { mapeadorTemplateService } from "@/services/mapeador-template.service";
import { flattenCampos } from "@/types/mapeador";
import type {
  CamposPorEtapa,
  MapeadorEtapaDTO,
  MapeadorFeedback,
  MapeadorInformacoesAdicionais,
  MapeadorProjetoDTO,
  MapeadorProjetoSummary,
  MapeadorPrototipoConfig,
  MapeadorTemplateSummary,
} from "@/types/mapeador";

function toEtapaDTO(etapa: {
  id: string;
  ordem: number;
  nome: string;
  condicao: string | null;
  regras: string | null;
  camposPorEtapa: unknown;
  feedbacks: unknown;
}): MapeadorEtapaDTO {
  return {
    id: etapa.id,
    ordem: etapa.ordem,
    nome: etapa.nome,
    condicao: etapa.condicao,
    regras: etapa.regras,
    camposPorEtapa: (etapa.camposPorEtapa as CamposPorEtapa | null) ?? [],
    feedbacks: (etapa.feedbacks as MapeadorFeedback[] | null) ?? [],
  };
}

/**
 * Who is asking: admins see every project; others see a project by its client (released to the user),
 * by its creator when it has no client, or because an admin released that project to them.
 */
export type MapeadorAccess = Pick<RequestContext, "organizationId" | "userId" | "allowedClientIds" | "role">;

/** `where` shared by every read/write on a project (without `deletedAt`, which each call decides). */
async function projetoScope(a: MapeadorAccess): Promise<Prisma.MapeadorProjetoWhereInput> {
  if (isAdminScope(a)) return { organizationId: a.organizationId };
  const released = await grantedRecordIds(a.userId, "MAPEADOR_PROJETO");
  return {
    organizationId: a.organizationId,
    // A released project never widens client access: only projects without a client follow the release.
    OR: [
      { clienteId: { in: a.allowedClientIds } },
      { clienteId: null, OR: [{ createdByUserId: a.userId }, ...(released.length ? [{ id: { in: released } }] : [])] },
    ],
  };
}

/** The project, if the user may see it — also the guard before changing it or its steps. */
async function findProjeto(id: string, a: MapeadorAccess) {
  const projeto = await prisma.mapeadorProjeto.findFirst({ where: { id, deletedAt: null, ...(await projetoScope(a)) }, select: { id: true } });
  if (!projeto) throw new Error("Projeto não encontrado");
  return projeto;
}

/** One automatic copy at most every 10 minutes (typing saves constantly); the 30 newest are kept. */
const VERSION_INTERVAL_MS = 10 * 60_000;
const VERSIONS_KEPT = 30;

async function keepVersion(projetoId: string, a: MapeadorAccess, force = false) {
  try {
    const last = await prisma.mapeadorVersao.findFirst({ where: { projetoId }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
    if (!force && last && Date.now() - last.createdAt.getTime() < VERSION_INTERVAL_MS) return;
    const projeto = await mapeadorService.getProjeto(projetoId, a);
    if (!projeto) return;
    await prisma.mapeadorVersao.create({
      data: { projetoId, createdById: a.userId, snapshot: projeto as unknown as Prisma.InputJsonValue },
    });
    const old = await prisma.mapeadorVersao.findMany({ where: { projetoId }, orderBy: { createdAt: "desc" }, skip: VERSIONS_KEPT, select: { id: true } });
    if (old.length) await prisma.mapeadorVersao.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
  } catch (error) {
    // A failed copy must not stop the person from saving their work.
    console.error("[mapeador] falha ao guardar versão:", (error as Error).message);
  }
}

export const mapeadorService = {
  async listVersions(projetoId: string, a: MapeadorAccess) {
    await findProjeto(projetoId, a);
    const rows = await prisma.mapeadorVersao.findMany({ where: { projetoId }, orderBy: { createdAt: "desc" } });
    const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.createdById) } }, select: { id: true, name: true } });
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      author: users.find((u) => u.id === r.createdById)?.name ?? "—",
      steps: (r.snapshot as unknown as MapeadorProjetoDTO).etapas.length,
    }));
  },

  /** The current state is kept first, so restoring can itself be undone. */
  async restoreVersion(projetoId: string, versionId: string, a: MapeadorAccess) {
    await findProjeto(projetoId, a);
    const version = await prisma.mapeadorVersao.findFirst({ where: { id: versionId, projetoId } });
    if (!version) throw new Error("Versão não encontrada");
    const data = version.snapshot as unknown as MapeadorProjetoDTO;
    await keepVersion(projetoId, a, true);
    await prisma.$transaction([
      prisma.mapeadorEtapa.deleteMany({ where: { projetoId } }),
      ...data.etapas.map((etapa, index) =>
        prisma.mapeadorEtapa.create({
          data: {
            id: etapa.id,
            projetoId,
            ordem: etapa.ordem ?? index + 1,
            nome: etapa.nome,
            condicao: etapa.condicao,
            regras: etapa.regras,
            camposPorEtapa: (etapa.camposPorEtapa ?? []) as unknown as Prisma.InputJsonValue,
            feedbacks: (etapa.feedbacks ?? []) as unknown as Prisma.InputJsonValue,
          },
        })
      ),
      prisma.mapeadorProjeto.update({
        where: { id: projetoId, organizationId: a.organizationId },
        data: {
          informacoesAdicionais: (data.informacoesAdicionais ?? {}) as Prisma.InputJsonValue,
          prototipoConfig: (data.prototipoConfig ?? {}) as Prisma.InputJsonValue,
        },
      }),
    ]);
  },

  async listProjetos(a: MapeadorAccess): Promise<MapeadorProjetoSummary[]> {
    const projetos = await prisma.mapeadorProjeto.findMany({
      where: { ...(await projetoScope(a)), deletedAt: null },
      orderBy: { updatedAt: "desc" },
      include: {
        _count: { select: { etapas: true } },
        etapas: { select: { nome: true } },
        cliente: { select: { id: true, name: true, color: true } },
      },
    });
    return projetos.map((p) => ({
      id: p.id,
      nome: p.nome,
      etapasCount: p._count.etapas,
      etapaNomes: p.etapas.map((e) => e.nome),
      cliente: p.cliente ? { id: p.cliente.id, name: p.cliente.name, color: p.cliente.color } : null,
      updatedAt: p.updatedAt.toISOString(),
    }));
  },

  async getProjeto(id: string, a: MapeadorAccess): Promise<MapeadorProjetoDTO | null> {
    const projeto = await prisma.mapeadorProjeto.findFirst({
      where: { id, ...(await projetoScope(a)), deletedAt: null },
      include: {
        etapas: {
          orderBy: { ordem: "asc" },
          select: { id: true, ordem: true, nome: true, condicao: true, regras: true, camposPorEtapa: true, feedbacks: true },
        },
      },
      omit: { prototipoConfig: false },
    });
    if (!projeto) return null;

    return {
      id: projeto.id,
      nome: projeto.nome,
      informacoesAdicionais: (projeto.informacoesAdicionais as MapeadorInformacoesAdicionais | null) ?? {},
      prototipoConfig: (projeto.prototipoConfig as MapeadorPrototipoConfig | null) ?? {},
      etapas: projeto.etapas.map(toEtapaDTO),
    };
  },

  /** Every project with its steps in one query (the prototype's "gerar para todos" view). */
  async listProjetosCompletos(a: MapeadorAccess): Promise<MapeadorProjetoDTO[]> {
    const projetos = await prisma.mapeadorProjeto.findMany({
      where: { ...(await projetoScope(a)), deletedAt: null },
      // The prototype needs the JSON columns the global omit (lib/prisma.ts) leaves out of lists.
      omit: { prototipoConfig: false },
      include: {
        etapas: {
          orderBy: { ordem: "asc" },
          select: { id: true, ordem: true, nome: true, condicao: true, regras: true, camposPorEtapa: true, feedbacks: true },
        },
      },
      orderBy: { nome: "asc" },
    });
    return projetos.map((projeto) => ({
      id: projeto.id,
      nome: projeto.nome,
      informacoesAdicionais: (projeto.informacoesAdicionais as MapeadorInformacoesAdicionais | null) ?? {},
      prototipoConfig: (projeto.prototipoConfig as MapeadorPrototipoConfig | null) ?? {},
      etapas: projeto.etapas.map(toEtapaDTO),
    }));
  },

  async createProjeto(nome: string, a: MapeadorAccess, clienteId?: string | null) {
    if (clienteId) assertClientAllowed(clienteId, a.allowedClientIds);
    return prisma.mapeadorProjeto.create({
      data: { nome, organizationId: a.organizationId, clienteId: clienteId || null, createdByUserId: a.userId },
    });
  },

  async renameProjeto(id: string, nome: string, a: MapeadorAccess) {
    await findProjeto(id, a);
    return prisma.mapeadorProjeto.update({ where: { id, organizationId: a.organizationId }, data: { nome } });
  },

  async updateCliente(id: string, clienteId: string | null, a: MapeadorAccess) {
    await findProjeto(id, a);
    if (clienteId) assertClientAllowed(clienteId, a.allowedClientIds);
    return prisma.mapeadorProjeto.update({ where: { id, organizationId: a.organizationId }, data: { clienteId } });
  },

  async softDeleteProjeto(id: string, a: MapeadorAccess) {
    await findProjeto(id, a);
    return prisma.mapeadorProjeto.update({ where: { id, organizationId: a.organizationId }, data: { deletedAt: new Date() } });
  },

  async updateInformacoesAdicionais(id: string, data: MapeadorInformacoesAdicionais, a: MapeadorAccess) {
    await findProjeto(id, a);
    await keepVersion(id, a);
    return prisma.mapeadorProjeto.update({
      where: { id, organizationId: a.organizationId },
      data: { informacoesAdicionais: data as Prisma.InputJsonValue },
    });
  },

  async updatePrototipoConfig(id: string, data: MapeadorPrototipoConfig, a: MapeadorAccess) {
    await findProjeto(id, a);
    await keepVersion(id, a);
    return prisma.mapeadorProjeto.update({
      where: { id, organizationId: a.organizationId },
      data: { prototipoConfig: data as Prisma.InputJsonValue },
    });
  },

  async createEtapa(projetoId: string, nome: string, a: MapeadorAccess) {
    await findProjeto(projetoId, a);
    await keepVersion(projetoId, a);

    const last = await prisma.mapeadorEtapa.findFirst({
      where: { projetoId },
      orderBy: { ordem: "desc" },
    });
    return prisma.mapeadorEtapa.create({
      data: { projetoId, nome, ordem: (last?.ordem ?? 0) + 1, camposPorEtapa: [], feedbacks: [] },
    });
  },

  async duplicateEtapa(etapaId: string, a: MapeadorAccess) {
    const etapa = await prisma.mapeadorEtapa.findFirst({
      where: { id: etapaId, projeto: { deletedAt: null, ...(await projetoScope(a)) } },
      omit: { camposPorEtapa: false },
    });
    if (!etapa) throw new Error("Etapa não encontrada");
    await keepVersion(etapa.projetoId, a);

    const last = await prisma.mapeadorEtapa.findFirst({
      where: { projetoId: etapa.projetoId },
      orderBy: { ordem: "desc" },
    });
    return prisma.mapeadorEtapa.create({
      data: {
        projetoId: etapa.projetoId,
        nome: `${etapa.nome} (cópia)`,
        condicao: etapa.condicao,
        regras: etapa.regras,
        camposPorEtapa: etapa.camposPorEtapa ?? [],
        feedbacks: etapa.feedbacks ?? [],
        ordem: (last?.ordem ?? 0) + 1,
      },
    });
  },

  async updateEtapa(
    etapaId: string,
    data: {
      nome?: string;
      condicao?: string | null;
      regras?: string | null;
      camposPorEtapa?: CamposPorEtapa;
      feedbacks?: MapeadorFeedback[];
    },
    a: MapeadorAccess
  ) {
    const etapa = await prisma.mapeadorEtapa.findFirst({
      where: { id: etapaId, projeto: { deletedAt: null, ...(await projetoScope(a)) } },
    });
    if (!etapa) throw new Error("Etapa não encontrada");
    await keepVersion(etapa.projetoId, a);

    return prisma.mapeadorEtapa.update({
      where: { id: etapaId },
      data: {
        ...data,
        camposPorEtapa: data.camposPorEtapa as unknown as Prisma.InputJsonValue,
        feedbacks: data.feedbacks as unknown as Prisma.InputJsonValue,
      },
    });
  },

  async deleteEtapa(etapaId: string, a: MapeadorAccess) {
    const etapa = await prisma.mapeadorEtapa.findFirst({
      where: { id: etapaId, projeto: { deletedAt: null, ...(await projetoScope(a)) } },
    });
    if (!etapa) throw new Error("Etapa não encontrada");
    await keepVersion(etapa.projetoId, a);

    return prisma.mapeadorEtapa.delete({ where: { id: etapaId } });
  },

  async reorderEtapas(projetoId: string, orderedIds: string[], a: MapeadorAccess) {
    await findProjeto(projetoId, a);
    // Only steps of that project (an id of another project's step must not be reordered through this one).
    const own = await prisma.mapeadorEtapa.count({ where: { projetoId, id: { in: orderedIds } } });
    if (own !== new Set(orderedIds).size) throw new Error("Etapa não encontrada");
    await keepVersion(projetoId, a);

    await prisma.$transaction(
      orderedIds.map((id, index) => prisma.mapeadorEtapa.update({ where: { id }, data: { ordem: index + 1 } }))
    );
  },

  async importProjeto(data: MapeadorProjetoDTO, a: MapeadorAccess) {
    return prisma.mapeadorProjeto.create({
      data: {
        organizationId: a.organizationId,
        // No client on an import: only its creator (and admins) see it until it is linked to one.
        createdByUserId: a.userId,
        nome: data.nome,
        informacoesAdicionais: (data.informacoesAdicionais ?? {}) as Prisma.InputJsonValue,
        prototipoConfig: (data.prototipoConfig ?? {}) as Prisma.InputJsonValue,
        etapas: {
          create: data.etapas.map((etapa, index) => ({
            ordem: etapa.ordem ?? index + 1,
            nome: etapa.nome,
            condicao: etapa.condicao,
            regras: etapa.regras,
            camposPorEtapa: (etapa.camposPorEtapa ?? []) as unknown as Prisma.InputJsonValue,
            feedbacks: (etapa.feedbacks ?? []) as unknown as Prisma.InputJsonValue,
          })),
        },
      },
    });
  },

  async listTemplates(organizationId: string): Promise<MapeadorTemplateSummary[]> {
    const padroes = await mapeadorTemplateService.findPadraoByNomes(
      MAPEADOR_RUBEUS_TEMPLATES.map((t) => t.nome),
      organizationId
    );
    // When the org saved a modelo as the default for a "Padrão Rubeus" nome (see
    // mapeadorTemplateService.setPadrao), its content silently replaces the static JSON template of
    // the same name — same id/origem, so the selection UI doesn't change, just what gets created.
    const rubeus: MapeadorTemplateSummary[] = MAPEADOR_RUBEUS_TEMPLATES.map((t) => {
      const override = padroes.get(t.nome);
      const etapas = override?.etapas ?? t.etapas;
      return {
        id: t.id,
        nome: t.nome,
        etapasCount: etapas.length,
        itensCount: etapas.reduce((sum, e) => sum + e.camposPorEtapa.reduce((s, p) => s + flattenCampos(p.campos).length, 0), 0),
        origem: "rubeus" as const,
      };
    });
    const modelos = await mapeadorTemplateService.listSummaries(organizationId);
    return [...rubeus, ...modelos];
  },

  async createProjetosFromTemplates(templateIds: string[], a: MapeadorAccess, clienteId?: string | null) {
    const { organizationId } = a;
    if (clienteId) assertClientAllowed(clienteId, a.allowedClientIds);
    const created: { id: string; nome: string }[] = [];
    for (const templateId of templateIds) {
      // Static "Padrão Rubeus" templates are checked first (fixed slug ids, e.g.
      // "vestibular-presencial"); anything else is looked up as a user-saved modelo (UUID id).
      const staticTemplate = getMapeadorTemplate(templateId);
      const template = staticTemplate
        ? ((await mapeadorTemplateService.findPadraoByNomes([staticTemplate.nome], organizationId)).get(staticTemplate.nome) ?? staticTemplate)
        : await mapeadorTemplateService.get(templateId, organizationId);
      if (!template) continue;

      const projeto = await prisma.mapeadorProjeto.create({
        data: {
          organizationId,
          clienteId: clienteId || null,
          createdByUserId: a.userId,
          nome: template.nome,
          informacoesAdicionais: template.informacoesAdicionais as Prisma.InputJsonValue,
          etapas: {
            create: template.etapas.map((etapa) => ({
              ordem: etapa.ordem,
              nome: etapa.nome,
              condicao: etapa.condicao,
              regras: etapa.regras,
              camposPorEtapa: etapa.camposPorEtapa as unknown as Prisma.InputJsonValue,
              feedbacks: etapa.feedbacks as unknown as Prisma.InputJsonValue,
            })),
          },
        },
      });
      created.push({ id: projeto.id, nome: projeto.nome });
    }
    return created;
  },
};
