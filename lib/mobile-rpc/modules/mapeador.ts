import {
  createMapeadorEtapa,
  createMapeadorProjeto,
  createMapeadorProjetosFromTemplates,
  deleteMapeadorEtapa,
  deleteMapeadorProjeto,
  duplicateMapeadorEtapa,
  getMapeadorProjeto,
  importMapeadorProjeto,
  listClientesParaMapeador,
  listMapeadorProjetos,
  listMapeadorProjetosCompletos,
  listMapeadorTemplates,
  renameMapeadorProjeto,
  reorderMapeadorEtapas,
  updateMapeadorEtapa,
  updateMapeadorInformacoesAdicionais,
  updateMapeadorProjetoCliente,
  updateMapeadorPrototipoConfig,
} from "@/actions/mapeador"
import { exportMapeadorProjetoJson, exportMapeadorProjetoXlsx, exportMapeadorPrototipoHtml } from "@/actions/mapeador-export"
import {
  checkClienteIdentidadeTema,
  createMapeadorTema,
  getClienteVisualIdentity,
  listClientesParaTema,
  listMapeadorTemas,
  updateMapeadorTema,
} from "@/actions/mapeador-tema"
import { createMapeadorTemplateModelo, deleteMapeadorTemplateModelo } from "@/actions/mapeador-template"
import { uploadMapeadorImagem } from "@/actions/mapeador-upload"
import { buildPrototipoPdf } from "@/components/mapeador/prototipo/export-pdf"
import { hasPermission } from "@/lib/permissions"
import { rpc, str, strList, type RpcModule } from "@/lib/mobile-rpc/define"
import type { MapeadorTemaConfig } from "@/types/mapeador"

const projetos = "mapeador_projetos"
const temas = "mapeador_temas"
const read = [projetos, "read"] as const
const update = [projetos, "update"] as const

const record = (value: unknown) => (value && typeof value === "object" ? (value as Record<string, unknown>) : {})

/**
 * Mapeador de Experiências. Every procedure calls the web's Server Action, which validates the input
 * and checks the permission again.
 */
export const mapeador: RpcModule = {
  "mapeador.list": rpc(read, async (ctx) => {
    const [list, templates, clientes] = await Promise.all([listMapeadorProjetos(), listMapeadorTemplates(), listClientesParaMapeador()])
    return {
      projetos: list,
      templates,
      clientes,
      can: {
        create: hasPermission(ctx.permissions, projetos, "create"),
        delete: hasPermission(ctx.permissions, projetos, "delete"),
      },
    }
  }),
  "mapeador.project": rpc(read, async (ctx, id: unknown) => {
    const [projeto, clientes] = await Promise.all([getMapeadorProjeto(str(id)), listClientesParaMapeador()])
    const can = (resource: string, action: string) => hasPermission(ctx.permissions, resource, action)
    return {
      projeto,
      clientes,
      can: {
        update: can(projetos, "update"),
        create: can(projetos, "create"),
        readThemes: can(temas, "read"),
        createThemes: can(temas, "create"),
        updateThemes: can(temas, "update"),
      },
    }
  }),
  "mapeador.projectsFull": rpc(read, () => listMapeadorProjetosCompletos()),
  "mapeador.create": rpc([projetos, "create"], (_ctx, nome: unknown, clienteId: unknown) => createMapeadorProjeto(str(nome), str(clienteId) || null)),
  "mapeador.createFromTemplates": rpc([projetos, "create"], (_ctx, ids: unknown, clienteId: unknown) =>
    createMapeadorProjetosFromTemplates(strList(ids), str(clienteId) || null)
  ),
  "mapeador.import": rpc([projetos, "create"], (_ctx, json: unknown) => importMapeadorProjeto(str(json))),
  "mapeador.delete": rpc([projetos, "delete"], (_ctx, id: unknown) => deleteMapeadorProjeto(str(id))),
  "mapeador.saveAsTemplate": rpc(read, (_ctx, id: unknown, nome: unknown, padrao: unknown) =>
    createMapeadorTemplateModelo(str(id), str(nome), padrao === true)
  ),
  "mapeador.deleteTemplate": rpc([projetos, "delete"], (_ctx, id: unknown) => deleteMapeadorTemplateModelo(str(id))),
  "mapeador.rename": rpc(update, (_ctx, id: unknown, nome: unknown) => renameMapeadorProjeto(str(id), str(nome))),
  "mapeador.setClient": rpc(update, (_ctx, id: unknown, clienteId: unknown) => updateMapeadorProjetoCliente(str(id), str(clienteId) || null)),
  "mapeador.updateInfo": rpc(update, (_ctx, id: unknown, data: unknown) =>
    updateMapeadorInformacoesAdicionais(str(id), record(data) as Record<string, string | undefined>)
  ),
  "mapeador.updatePrototype": rpc(update, (_ctx, id: unknown, data: unknown) => updateMapeadorPrototipoConfig(str(id), record(data))),
  "mapeador.createStage": rpc(update, (_ctx, id: unknown, nome: unknown) => createMapeadorEtapa(str(id), str(nome))),
  "mapeador.duplicateStage": rpc(update, (_ctx, etapaId: unknown, id: unknown) => duplicateMapeadorEtapa(str(etapaId), str(id))),
  "mapeador.updateStage": rpc(update, (_ctx, etapaId: unknown, id: unknown, data: unknown) =>
    updateMapeadorEtapa(str(etapaId), str(id), record(data))
  ),
  "mapeador.deleteStage": rpc(update, (_ctx, etapaId: unknown, id: unknown) => deleteMapeadorEtapa(str(etapaId), str(id))),
  "mapeador.reorderStages": rpc(update, (_ctx, id: unknown, ids: unknown) => reorderMapeadorEtapas(str(id), strList(ids))),
  "mapeador.exportJson": rpc(read, (_ctx, id: unknown) => exportMapeadorProjetoJson(str(id))),
  "mapeador.exportXlsx": rpc(read, (_ctx, id: unknown) => exportMapeadorProjetoXlsx(str(id))),
  "mapeador.exportPrototype": rpc(read, (_ctx, id: unknown, gerarPara: unknown) =>
    exportMapeadorPrototipoHtml(str(id), gerarPara === "todos" ? "todos" : "atual")
  ),
  // The web builds this PDF in the browser; the app gets the same document from here.
  "mapeador.exportPdf": rpc(read, async (_ctx, id: unknown, gerarPara: unknown, orientation: unknown) => {
    const atual = await getMapeadorProjeto(str(id))
    if (!atual) return { success: false, error: "Projeto não encontrado" }
    const list = gerarPara === "todos" ? await listMapeadorProjetosCompletos() : [atual]
    const { doc, fileName } = buildPrototipoPdf(list, orientation === "portrait" ? "portrait" : "landscape")
    return { success: true, base64: Buffer.from(doc.output("arraybuffer")).toString("base64"), fileName }
  }),
  "mapeador.themes": rpc([temas, "read"], () => listMapeadorTemas()),
  "mapeador.themeClients": rpc([temas, "read"], () => listClientesParaTema()),
  "mapeador.clientIdentity": rpc([temas, "read"], (_ctx, clienteId: unknown) => getClienteVisualIdentity(str(clienteId))),
  "mapeador.checkIdentity": rpc([temas, "read"], (_ctx, config: unknown) => checkClienteIdentidadeTema(record(config))),
  "mapeador.createTheme": rpc([temas, "create"], (_ctx, nome: unknown, config: unknown) =>
    createMapeadorTema(str(nome), record(config) as MapeadorTemaConfig)
  ),
  "mapeador.updateTheme": rpc([temas, "update"], (_ctx, id: unknown, data: unknown) =>
    updateMapeadorTema(str(id), record(data) as { nome?: string; config?: MapeadorTemaConfig })
  ),
  "mapeador.uploadImage": rpc(update, (_ctx, form: unknown) => uploadMapeadorImagem(form as FormData), { form: [0] }),
}
