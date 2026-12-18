/**
 * The "Postman" of the CRM: a fixed collection of READ requests. The screen only fills `fields`;
 * URL, `origem` and `token` (or the session) are resolved on the server. Nothing here is a secret,
 * so this file is client-safe. Write endpoints (cadastro de contato/evento, exclusões) are NOT in it.
 */

export type CrmRequestAuth = "public" | "session"

export interface CrmRequestField {
  key: string
  label: string
  type: "text" | "number" | "boolean"
  required?: boolean
  default?: string
  hint?: string
}

export interface CrmRequestDef {
  id: string
  folder: string
  name: string
  auth: CrmRequestAuth
  method: "GET" | "POST"
  /** Under `{crm}/api/`. `{id}` is replaced by the `id` field (digits only). */
  path: string
  description: string
  fields: CrmRequestField[]
  /** Answers with a very large payload (the CRM builds a whole screen): asks for confirmation. */
  heavy?: boolean
  /** How long identical answers are reused. Catalogs change rarely. */
  cacheSeconds?: number
  /** At least one of these fields must be filled (searches). */
  oneOf?: string[]
}

const id = (hint = "Id do contato no CRM"): CrmRequestField => ({ key: "id", label: "Id", type: "number", required: true, hint })

const catalog = (idSuffix: string, path: string, name: string, folder = "Catálogos"): CrmRequestDef => ({
  id: idSuffix,
  folder,
  name,
  auth: "public",
  method: "POST",
  path,
  description: "Lista de apoio; muda raramente (resposta reutilizada por 24 h).",
  fields: [],
  cacheSeconds: 86_400,
})

export const CRM_COLLECTION: CrmRequestDef[] = [
  {
    id: "contato-dados-pessoas",
    folder: "Contatos (token + origem)",
    name: "Buscar contatos",
    auth: "public",
    method: "POST",
    path: "Contato/dadosPessoas",
    description: "Busca por trecho (sem diferenciar acentos). Os campos preenchidos combinam com E.",
    oneOf: ["nome", "email", "telefone", "cpf", "cnpj"],
    fields: [
      { key: "nome", label: "Nome", type: "text", hint: "Mín. 3 letras" },
      { key: "email", label: "E-mail", type: "text" },
      { key: "telefone", label: "Telefone", type: "text" },
      { key: "cpf", label: "CPF", type: "text" },
      { key: "cnpj", label: "CNPJ", type: "text" },
      { key: "naturezaJuridica", label: "Natureza jurídica", type: "number", default: "1", hint: "1 = pessoa física, 2 = jurídica" },
    ],
  },
  { id: "contato-dados-pessoa", folder: "Contatos (token + origem)", name: "Dados do contato", auth: "public", method: "POST", path: "Contato/dadosPessoa", description: "Um contato pelo id.", fields: [id()] },
  { id: "contato-oportunidades", folder: "Contatos (token + origem)", name: "Oportunidades do contato", auth: "public", method: "POST", path: "Contato/listarOportunidades", description: "Registros/oportunidades de um contato.", fields: [id()] },
  { id: "contato-mesclados", folder: "Contatos (token + origem)", name: "Contatos mesclados", auth: "public", method: "POST", path: "Contato/listarPessoasMescladas", description: "Contatos que foram mesclados neste.", fields: [id()] },
  { id: "registro-dados", folder: "Contatos (token + origem)", name: "Dados do registro", auth: "public", method: "POST", path: "Registro/dados", description: "Registro (oportunidade) pelo id. O retorno não é documentado pela Rubeus.", fields: [id("Id do registro no CRM")] },
  { id: "evento-tipos", folder: "Eventos (token + origem)", name: "Tipos de evento", auth: "public", method: "POST", path: "Evento/listarTipoEvento", description: "Tipos de evento cadastrados. A API pública não lista eventos de um contato.", fields: [], cacheSeconds: 86_400 },
  catalog("curso-cursos", "Curso/listarCursos", "Cursos"),
  catalog("curso-ofertas", "Curso/listarOfertas", "Ofertas"),
  catalog("unidades", "Unidade/listarUnidades", "Unidades"),
  catalog("locais-oferta", "LocalOferta/listarLocaisOferta", "Locais de oferta"),
  catalog("niveis-ensino", "Registro/listarNiveisEnsino", "Níveis de ensino"),
  catalog("tipos-pessoa", "Registro/listarTiposPessoa", "Tipos de pessoa"),
  catalog("modalidades", "Modalidade/listarModalidades", "Modalidades"),
  catalog("deficiencias", "Contato/listarDeficiencias", "Deficiências"),
  catalog("lgpd-bases", "Lgpd/listarBasesLegais", "LGPD — bases legais", "LGPD"),
  {
    id: "int-listar-pessoas",
    folder: "Telas do CRM (sessão Rubeus)",
    name: "Listar pessoas",
    auth: "session",
    method: "POST",
    path: "Pessoa/listarPessoas",
    description: "Lista da tela de contatos. Atenção ao limite: cada chamada pesa no CRM do cliente.",
    fields: [
      { key: "limite", label: "Limite", type: "number", default: "20", hint: "Máx. 100 aqui" },
      { key: "filtro", label: "Filtro", type: "number", default: "1" },
      { key: "indiceFilaRequisicao", label: "Índice da fila", type: "number", default: "1" },
    ],
  },
  {
    id: "int-navegacao-tela",
    folder: "Telas do CRM (sessão Rubeus)",
    name: "Ficha completa (Navegacao/Tela)",
    auth: "session",
    method: "GET",
    path: "Navegacao/Tela/5/2/?id={id}",
    description: "JSON muito grande (tela inteira do contato). Prefira 'Dados do contato' e 'Oportunidades'.",
    fields: [id()],
    heavy: true,
  },
  {
    id: "int-tipos-periodo",
    folder: "Telas do CRM (sessão Rubeus)",
    name: "Tipos de período",
    auth: "session",
    method: "POST",
    path: "Filtro/listarTiposPeriodo",
    description: "Opções do filtro de período.",
    fields: [
      { key: "metodo", label: "Método", type: "text", default: "Filtro/listarTiposPeriodo" },
      { key: "filtro", label: "Filtro", type: "boolean", default: "true" },
      { key: "indiceFilaRequisicao", label: "Índice da fila", type: "number", default: "1" },
    ],
    cacheSeconds: 3600,
  },
  {
    id: "int-listar-eventos",
    folder: "Telas do CRM (sessão Rubeus)",
    name: "Eventos do contato",
    auth: "session",
    method: "POST",
    path: "Pessoa/listarEventos",
    description: "Eventos do contato (a resposta chega ordenada como o CRM envia).",
    fields: [id(), { key: "indiceFilaRequisicao", label: "Índice da fila", type: "number", default: "2" }],
  },
  {
    id: "int-oportunidade-dados",
    folder: "Telas do CRM (sessão Rubeus)",
    name: "Dados da oportunidade",
    auth: "session",
    method: "POST",
    path: "Oportunidade/dados",
    description: "Oportunidade pelo id do registro.",
    fields: [
      id("Id do registro"),
      { key: "apenasOpcoesHabilitados", label: "Apenas opções habilitadas", type: "number", default: "1" },
      { key: "indiceFilaRequisicao", label: "Índice da fila", type: "number", default: "1" },
    ],
  },
]

export const findCrmRequest = (requestId: string) => CRM_COLLECTION.find((r) => r.id === requestId)

/** Validates and normalizes what the screen sent against the definition. Throws a user-facing message. */
export function buildRequestParams(def: CrmRequestDef, input: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const field of def.fields) {
    const raw = input[field.key] ?? field.default
    const text = raw === undefined || raw === null ? "" : String(raw).trim()
    if (!text) {
      if (field.required) throw new Error(`Informe ${field.label}.`)
      continue
    }
    if (field.type === "number") {
      if (!/^\d{1,18}$/.test(text)) throw new Error(`${field.label} deve ser um número.`)
      out[field.key] = Number(text)
    } else if (field.type === "boolean") {
      out[field.key] = text === "true" || text === "1"
    } else {
      if (text.length > 200) throw new Error(`${field.label} é muito longo.`)
      out[field.key] = text
    }
  }
  if (def.oneOf && !def.oneOf.some((k) => k in out)) throw new Error("Preencha ao menos um dos campos de busca.")
  if (def.id === "int-listar-pessoas" && Number(out.limite) > 100) throw new Error("O limite máximo é 100.")
  if (def.id === "contato-dados-pessoas" && typeof out.nome === "string" && out.nome.length < 3) throw new Error("O nome precisa de ao menos 3 letras.")
  return out
}

/** Exportable collection (Postman v2.1) — variables only, never a token. */
export function toPostmanCollection() {
  const folders = [...new Set(CRM_COLLECTION.map((r) => r.folder))]
  const urlOf = (r: CrmRequestDef) => `{{crm_url}}/api/${r.path.replace("{id}", "{{contato_id}}")}`
  return {
    info: { name: "CRM Rubeus (leitura)", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json" },
    variable: [
      { key: "crm_url", value: "https://SEU-CLIENTE.apprubeus.com.br" },
      { key: "origem", value: "" },
      { key: "token", value: "", type: "secret" },
      { key: "contato_id", value: "" },
    ],
    item: folders.map((folder) => ({
      name: folder,
      item: CRM_COLLECTION.filter((r) => r.folder === folder).map((r) => ({
        name: r.name,
        request:
          r.auth === "public"
            ? {
                method: r.method,
                header: [{ key: "Content-Type", value: "application/json" }],
                url: urlOf(r),
                body: { mode: "raw", raw: JSON.stringify({ origem: "{{origem}}", token: "{{token}}", ...Object.fromEntries(r.fields.map((f) => [f.key, f.key === "id" ? "{{contato_id}}" : f.default ?? ""])) }, null, 2) },
              }
            : {
                method: r.method,
                header: [{ key: "Content-Type", value: "application/x-www-form-urlencoded" }],
                url: urlOf(r),
                description: "Requer sessão (cookies) do navegador logado no CRM.",
                ...(r.method === "POST" ? { body: { mode: "urlencoded", urlencoded: r.fields.map((f) => ({ key: f.key, value: f.key === "id" ? "{{contato_id}}" : f.default ?? "" })) } } : {}),
              },
      })),
    })),
  }
}
