/** Documentation model for a "Processo Seletivo" (selective process), mirroring the sections of
 *  the reference document (`[RB-33] [SENAI] - Documentação técnica_ Mapeamento da ficha.docx`):
 *  Etapa -> Lógica de exibição -> Descrição -> Passos (itens em ordem) -> Feedbacks.
 *
 *  Confirmed live against a real portal session: fields/components inside a passo come from the
 *  `content` array of `POST /selected-stage/{idPs}`, and a button's action pipeline (the docx's
 *  "RB.PS.IM.007 | Pré-Inscrição: ..." narrative) comes from that same content item's
 *  `button_actions` (ordered groups of TOTVS/Rubeus actions) and `forwardData` (redirect actions). */

export interface IntegracaoTotvsSpec {
  tabela?: string;
  campo?: string;
  sentenca?: string;
}

/** Always present on an action — `configurada: false` (with the other fields absent) whenever
 *  codColigada/codSistema/codConsulta aren't ALL filled, per explicit instruction: an action
 *  without a real TOTVS consulta must say so plainly rather than showing a half-empty block. */
export type FonteDadosSpec =
  | { configurada: false }
  | {
      configurada: true;
      codColigada: string;
      codSistema: string;
      codConsulta: string;
      usaCache: boolean;
      frequenciaCache?: string;
      contexto: { nome: string; campoVinculado?: string }[];
    };

/** The real configured SQL query for a stage ("etapa") or step ("passo") — from `GET
 *  /selective-process/get-stage-querys/{stage_id}` and `GET /step/querys/{step_id}` respectively.
 *  Same "configurada: false unless everything's filled" rule as `FonteDadosSpec`, and reuses
 *  `ParametroAcaoSpec` for the parameter list since the shape (campo do sistema/valor fixo) is
 *  identical. */
export type ConsultaSqlSpec =
  | { configurada: false }
  | {
      configurada: true;
      codColigada: string;
      codSistema: string;
      codConsulta: string;
      usaCache: boolean;
      frequenciaCache?: string;
      parametros: ParametroAcaoSpec[];
    };

export interface RegraLogicaItem {
  campo: string;
  regra: string;
  valor?: string;
}

/** The full display-logic config of a stage/step/component/action/encaminhamento — mirrors the
 *  builder's own "ficha": `acao` is `action_logic_id` (1/2), worded differently depending on
 *  whether the logic belongs to an element ("Mostrar"/"Ocultar") or an action ("Executar"/"Não
 *  executar"); `condicao` is `condition_logic_id` (1 = "Se alguma dessas regras corresponder" / OR,
 *  2 = "Se todas as regras corresponderem" / AND) describing how `regras` combine. */
export interface LogicaSpec {
  acao?: string;
  condicao?: string;
  regras: RegraLogicaItem[];
}

/** One direct child of an agrupamento's "Campos" list — `nome` is "Label (id)" for a resolvable
 *  system field, or the child's own raw label/name otherwise (e.g. a nested agrupamento, which
 *  defaults to the generic "Agrupamento" when never renamed in the builder — `logica`, the child's
 *  OWN display logic, is what actually tells two same-named nested agrupamentos apart). */
export interface CampoAgrupadoSpec {
  nome: string;
  logica?: LogicaSpec;
}

/** An agrupamento's own background config (`container_background_type`/`_color`/`_image`) — only
 *  built when at least one of the three is actually set, per explicit instruction: each of `tipo`/
 *  `cor`/`possuiImagemVinculada` is shown only when its own raw value isn't null. `_image` holds the
 *  file's storage path, which per explicit instruction is never shown directly — only whether one
 *  is linked. */
export interface BackgroundAgrupamentoSpec {
  tipo?: "Cor sólida" | "Imagem";
  cor?: string;
  possuiImagemVinculada?: boolean;
}

export type PlanoExecucao = "primeiro" | "segundo";

/** One "Nome campo / Tipo do campo / Campo sistema" row from the action's own parameter table —
 *  `fixed_param` on the raw record decides whether it's bound to a system field or a literal
 *  fixed value (confirmed live against the builder's own "Enviar parâmetros" UI). */
export interface ParametroAcaoSpec {
  nome: string;
  tipo: "Campo do sistema" | "Valor fixo";
  campoSistema?: string;
  valorFixo?: string;
}

/** One "Coluna / Tabela / Correspondente" row — the field mapping table shown for a Salvar
 *  Dados/Executar processo action (confirmed live: the action's own `fields[]`). */
export interface ColunaDataserverSpec {
  coluna: string;
  tabela?: string;
  correspondente: string;
}

/** "Realizar Consulta" / "Salvar Dados" / "Executar processo" (action_type_id 1/2/3, confirmed
 *  live against `list-totvs-action-types`) or "Ação Rubeus" (a differently-shaped record — no
 *  action_type_id from that catalog, identified by its own group type instead). */
export type TipoAcao = "Realizar consulta" | "Salvar dados" | "Executar processo" | "Ação Rubeus" | "Gerar relatório" | "Integração";

export interface EventoRubeusSpec {
  codigo: string;
  descricao?: string;
}

export interface PessoaVinculadaSpec {
  identificadorContato?: string;
  tipoContato?: string;
  alterarContatoPrincipal: boolean;
}

export interface AcaoBotaoSpec {
  ordem: number;
  /** The button_action group's own `description` (HTML stripped) — the name the builder shows for
   *  the action, e.g. "[FV#155]: Atualizar escola anterior". Used by "Busca de campos PS". */
  titulo?: string;
  plano: PlanoExecucao;
  grupo: string; // e.g. "Ações TOTVS" / "Ações Rubeus" / "Integrações" / "Gerar relatório"
  tipoAcao: TipoAcao;
  descricao: string;
  mensagemErro?: string;
  acaoParametrizada?: string; // e.g. "RB.PS.IM.007" — the consulta code, only for "Realizar consulta"
  dataserver?: string; // resolved name, only for "Salvar dados"/"Executar processo"
  colunas?: ColunaDataserverSpec[]; // only for "Salvar dados"/"Executar processo"
  camposConfigurados: string[]; // "Realizar consulta"'s own returned/bound fields
  parametros: ParametroAcaoSpec[];
  eventos?: EventoRubeusSpec[]; // only for "Ação Rubeus"
  pessoaVinculada?: PessoaVinculadaSpec; // only for "Ação Rubeus"
  logica?: LogicaSpec;
  ativada: boolean;
  /** Only rendered for action types that aren't themselves already a consulta (a "Realizar
   *  consulta" action's own coligada/sistema/consulta/parâmetros already covers this — showing a
   *  second "Fonte de dados" block would just repeat it, per explicit instruction). */
  fonteDados?: FonteDadosSpec;
}

export interface EncaminhamentoSpec {
  /** `redirect_type_id` (1-9) friendly label, e.g. "Abrir pop-up"/"Link externo" — confirmed live
   *  against the builder's own "Destino" dropdown. */
  tipo: string;
  destino: string;
  novaAba: boolean;
  /** Only present for "Link externo" (`redirect_type_id` 5) when `use_parameters` is set — same
   *  Campo do sistema/Valor fixo shape as an action's own parâmetros. */
  parametros?: ParametroAcaoSpec[];
  logica?: LogicaSpec;
  /** Only present for "Abrir pop-up" (`redirect_type_id` 7) — `popupId` is the raw `popup_id`
   *  (used by the fetch layer to know which `GET /api/popups/{id}` calls to make);
   *  `popupDetalhe` is that pop-up's own full config, fetched and parsed separately, per explicit
   *  instruction. `popupDetalhe` stays absent if the fetch failed or hasn't happened yet. */
  popupId?: number;
  popupDetalhe?: PopupSpec;
  /** Only present for "Página" (`redirect_type_id` 6) — the raw `page_id`, used by "Busca de
   *  campos PS" to know which `GET /api/pages/{id}` calls to make; `paginaDetalhe` is attached
   *  by that screen after the fetch (never by the documentation pipeline). */
  paginaId?: number;
  paginaDetalhe?: PaginaSpec;
  /** Only present for "Para outra etapa" (`redirect_type_id` 3) — the raw `stage_id`, resolved
   *  into the etapa's name by the fetch layer (`server/stage-redirects.ts`), which rewrites
   *  `destino`. */
  etapaId?: number;
  /** Structured target of a "Para outra etapa" encaminhamento (filled with `destino` by
   *  `server/stage-redirects.ts`): the etapa, its process and portal, and whether it belongs to the
   *  process being read. Lets "Comparar processos" show the full reference on both sides while
   *  comparing only what matters (target etapa name + own process vs. another one). */
  etapaDestino?: EtapaDestinoSpec;
}

export interface EtapaDestinoSpec {
  etapa: string;
  processo: string;
  portal?: string;
  mesmoProcesso: boolean;
}

/** A pop-up's own full configuration — `GET /api/popups/{popup_id}`, per explicit instruction.
 *  `alturaMaxima`/`larguraMaxima` are absent when the raw `maximum_height`/`maximum_width` is null
 *  (rendered as "Altura/Largura máxima não definida" by the caller); `itens` is the pop-up's own
 *  `content` array, parsed exactly like a passo's own items (same component/campo tree).
 *  `consultaSql` is the pop-up's own configured SQL query — `GET /api/popups/querys/{popup_id}`,
 *  same shape as a stage/step's own `ConsultaSqlSpec`. */
export interface PopupSpec {
  nome: string;
  permiteFechar: boolean;
  alturaMaxima?: string;
  larguraMaxima?: string;
  itens: ItemSpec[];
  consultaSql: ConsultaSqlSpec;
}

/** A page's own content — `GET /api/pages/{page_id}`, assumed to share the pop-up's shape (a flat
 *  `content` item list parsed with the same `mapItem` tree). Used by "Busca de campos PS". */
export interface PaginaSpec {
  nome: string;
  itens: ItemSpec[];
}

export interface ValidacaoRegra {
  tipo: string;
  ativado: boolean;
  mensagem?: string;
  valor?: string;
  codigo?: string;
  inverter?: boolean;
}

export interface CampoIdentidade {
  tipoCampo: string;
  tabelaProcessoSeletivo?: "Pessoa" | "Inscrição";
  multivalorado: boolean;
  integracaoRubeus?: { ativada: boolean; tabela?: string; coluna?: string };
  integracaoTotvs?: { ativada: boolean; tabela?: string; campo?: string; nomeAlternativo?: string };
}

export interface CampoBasico {
  rotulo?: string;
  placeholder?: string;
  posicaoRotulo?: string;
  transformarTexto?: string;
  descricao?: string;
  dica?: string;
  mascara?: string;
  sufixo?: string;
  prefixo?: string;
  classeCss?: string;
  desabilitar: boolean;
  esconder: boolean;
  esconderRotulo: boolean;
}

export interface CampoDados {
  tipoValorPadrao?: "simples" | "dinamico" | "externa";
  valorPadrao?: string;
  fonteExterna?: {
    tipoEnvio?: string;
    link?: string;
    salvaAutomaticamente: boolean;
    enviaParametros: boolean;
    parametros: { nome: string; regra?: string; campoVinculado?: string }[];
  };
  opcoesPredefinidas?: {
    ativado: boolean;
    fonte?: "TOTVS" | "Fonte externa" | "Manual";
    consultaConfigurada: boolean;
    opcoesManuais?: { label: string; value: string }[];
  };
  somenteLeitura: boolean;
}

export interface CampoDetalhado {
  identidade: CampoIdentidade;
  basico: CampoBasico;
  multivalorado?: { minOpcoes?: number; maxOpcoes?: number };
  validacoes: ValidacaoRegra[];
  dados: CampoDados;
  propriedades: Record<string, string>;
  vinculos: string[];
}

export type ItemCategoria = "campo" | "texto" | "agrupamento" | "botao" | "cep" | "html" | "upload" | "componente";

/** A single node in a passo's ordered item tree — one shape covering every component type found
 *  on a real process; only the fields relevant to `categoria` are populated. Containers/column
 *  groups nest their children in `filhos`, in the order configured. */
export interface ItemSpec {
  categoria: ItemCategoria;
  nome: string;
  tipo: string;
  /** ID numérico do campo no builder (`field_id`) — só populado para categoria "campo"/"cep".
   *  É o MESMO id usado pelo formulário público real como `name="data[<fieldId>]"` (confirmado
   *  ao vivo), usado pela automação de preenchimento (`lib/ps-ficha-automation/`) para montar o
   *  seletor do campo no navegador sem precisar adivinhar por texto/label. */
  fieldId?: number;
  /** The component record's own `id` — the one `GET /api/custom-component/{id}` takes. Used by
   *  "Busca de campos PS" to load a component's full config on demand. */
  componentId?: number;
  classeCss?: string;
  padding?: string;
  larguraMaxima?: string;
  alinhamento?: { direcao?: string; horizontal?: string; vertical?: string };
  background?: BackgroundAgrupamentoSpec;
  cssCodigo?: string;
  logica?: LogicaSpec;
  integracaoTotvs?: IntegracaoTotvsSpec;
  /** form.io `key` (the "identificador" a custom script reads as `data.<key>`). */
  chave?: string;
  /** The field's name in the system catalog (no id suffix) — e.g. "Turno" for a campo labelled
   *  "Em que horário". Used by the RB-33 model to name cascading fields like the builder does. */
  nomeSistema?: string;

  // categoria "campo"
  obrigatorio?: boolean;
  regras?: string[];
  detalhes?: CampoDetalhado;

  // categoria "agrupamento"
  /** "Agrupamento de campos ocultos" (see `hidden-group.ts`) and why it was classified so. */
  agrupamentoOculto?: boolean;
  motivoOculto?: string;
  camposAgrupados?: CampoAgrupadoSpec[]; // one entry per direct child field, per explicit instruction
  filhos?: ItemSpec[];

  // categoria "botao"
  nomeComponente?: string; // internal reference name (`name`) — distinct from `nome`, which is the visible label; set for every category, rendered in the docs only for botões
  tema?: string; // friendly name, e.g. "Elevado (btn-raised)"
  corBotao?: string;
  corTexto?: string;
  usaCorInstitucional?: boolean;
  temIcone?: boolean;
  escondido?: boolean;
  salvaDados?: boolean;
  fecharPopup?: boolean;
  redirecionaUsuario?: boolean;
  acoesPrimeiroPlano?: AcaoBotaoSpec[];
  acoesSegundoPlano?: AcaoBotaoSpec[];
  encaminhamentos?: EncaminhamentoSpec[];

  // categoria "cep"
  campoCepVinculado?: string;
  editavel?: boolean;

  // categoria "html"
  tipoHtml?: "script" | "html";
  conteudoHtml?: string;

  // categoria "upload"
  tamanhoMaximoMb?: number;
  multiplosArquivos?: boolean;
  extensoesBloqueadas?: boolean;
  camposVinculadosUpload?: { papel: string; campo: string }[];
}

export interface PassoSpec {
  nome: string;
  itens: ItemSpec[];
  consultaSql: ConsultaSqlSpec;
}

export interface FeedbackSpec {
  nome: string;
  condicao: string;
  /** The structured rules behind `condicao` — absent for the fallback feedback (no rules). */
  logica?: LogicaSpec;
  conclusivo: boolean;
}

export interface EtapaSpec {
  /** The stage's own id in the builder ("ID interno") — absent on models built before it existed. */
  id?: number;
  /** The id of the stage this one was copied from ("origem"), when the API exposes one. */
  idOrigem?: number;
  nome: string;
  ativa: boolean;
  logicaExibicao: LogicaSpec;
  descricao: string;
  consultaSql: ConsultaSqlSpec;
  passos: PassoSpec[];
  feedbacks: FeedbackSpec[];
}

export interface DocumentacaoPS {
  tituloPortal: string;
  /** The process's own `identifier` and its portal id — shown in the RB-33 subtitle. */
  identifier?: string;
  idPortal?: string;
  idPs: string;
  etapas: EtapaSpec[];
}

/** "claro" = the RB-33 code block; "escuro" = dark with syntax colors. */
export type CodeStyle = "claro" | "escuro";

export interface StyleConfig {
  titleFont: string;
  bodyFont: string;
  title1Color: string;
  title2Color: string;
  /** Título 3 e abaixo (passos, componentes, campos). */
  title3Color: string;
  textColor: string;
  /** Quando true, o preview da documentação acompanha o tema (claro/escuro) do app. */
  followAppTheme: boolean;
}

export const DEFAULT_STYLE: StyleConfig = {
  titleFont: "Poppins",
  bodyFont: "Poppins",
  title1Color: "#1fa7a6",
  title2Color: "#666666",
  title3Color: "#434343",
  textColor: "#434343",
  followAppTheme: false,
};

/** The "Conteúdo da documentação" answers. The three `detalhes*` flags are applied when the document
 *  is RENDERED (HTML/Markdown/DOCX), never when it's fetched — flipping one after generating just
 *  re-renders. "Não" turns the matching items into a bullet with just the name, but their display
 *  logic is always kept (it's what documents the flow). `escopoPortal` only matters in "Portal
 *  inteiro" mode and does change the fetch: "portal" skips the selective processes entirely. */
export interface DocOptions {
  /** Texto, agrupamento, botão, CEP, HTML, upload and generic componentes. */
  detalhesComponentes: boolean;
  /** Items of categoria "campo" (and the portal overview's own campos). */
  detalhesCampos: boolean;
  /** A botão's ações (primeiro/segundo plano) and encaminhamentos — independent of
   *  `detalhesComponentes`: a compact botão still lists its ações by this flag. */
  detalhesAcoesBotao: boolean;
  escopoPortal: "portal" | "tudo";
  /** "resumido" = the RB-33 layout (one line per field, numbered sections, one actions table per
   *  button); "detalhado" = the full per-item ficha. The three `detalhes*` flags only apply to
   *  "detalhado". */
  modelo: DocModelo;
  /** RB-33 only: append the custom-validation script source below its plain-language text. */
  incluirCodigoScript: boolean;
  /** Look of every code block, in both models. Generations saved before it existed use "claro". */
  estiloCodigo: CodeStyle;
}

export type DocModelo = "resumido" | "detalhado";

export const DEFAULT_DOC_OPTIONS: DocOptions = {
  detalhesComponentes: true,
  detalhesCampos: true,
  detalhesAcoesBotao: true,
  escopoPortal: "tudo",
  modelo: "resumido",
  incluirCodigoScript: false,
  estiloCodigo: "claro",
};

export const FONT_OPTIONS =["Poppins", "Roboto", "Arial", "Times New Roman", "Calibri"] as const;

/** Documentation model for a whole PORTAL (as opposed to a single processo seletivo) — the
 *  "Geral"/"Consultas"/"Scripts"/"Integrações"/"Segurança"/"Domínio"/"TOTVS" sections read from
 *  `admin.portal.apprbs.com.br/api/portal/*`, `/api/settings/*` and `/api/pages` for the given
 *  `idPortal`. The list of selective processes belonging to the portal (`selective-process-local`)
 *  is documented separately, one `DocumentacaoPS` per process — see `PortalProcessDocState`. */
export interface PortalPaginaSpec {
  nome: string;
  descricao: string;
}

/** Reuses `PopupSpec`'s own shape (`itens`/`consultaSql`) for the portal's LGPD pop-up. */
export interface PortalPopupResumo {
  nome: string;
  permiteFechar: boolean;
  itens: ItemSpec[];
  consultaSql: ConsultaSqlSpec;
}

export interface PortalCampoResumo {
  nome: string;
  detalhes: CampoDetalhado;
}

export interface PortalApplymentDetailFieldSpec {
  nome: string;
  tipo: string;
  posicao: number;
  alias?: string;
  valorFixo?: string;
  campoSistema?: string;
}

export interface PortalGeralSpec {
  nome: string;
  titulo: string;
  ativo: boolean;
  paginaEdicaoInscricao?: PortalPaginaSpec;
  paginaDetalhesUsuario?: PortalPaginaSpec;
  carregamentoInteligente: boolean;
  vlibrasAtivo: boolean;
  cabecalhoAtivo: boolean;
  cabecalhoTexto?: string;
  popupLgpd?: PortalPopupResumo;
  linkLogoff?: string;
  campoRegistro?: PortalCampoResumo;
  campoOfertaCurso?: PortalCampoResumo;
  campoLocalOferta?: PortalCampoResumo;
  camposDetalhesInscricao?: PortalApplymentDetailFieldSpec[];
  tituloSelectInscricoes: string;
  tituloBarraEtapas: string;
  tituloBarraPortalInscrito: string;
}

export interface PortalConsultaSpec {
  codigo: string;
  coligada: string;
  sistema: string;
  descricao: string;
  contexto?: { nome: string; campoVinculado?: string }[];
  parametros: ParametroAcaoSpec[];
  ativa: boolean;
  usaCache: boolean;
  frequenciaCache?: string;
}

export interface PortalScriptSpec {
  gtagCode?: string;
  scriptBody?: string;
  scriptBodyComCookies: boolean;
  scriptHead?: string;
  scriptHeadComCookies: boolean;
}

export interface PortalIntegracaoSpec {
  posicao: number;
  coligada: string;
  sistema: string;
  query: string;
  descricao: string;
  tbc?: string;
  codigoExterno: string;
}

export interface PortalSegurancaCampoSpec {
  label: string;
  tipo: string;
}

export type PortalDominioSpec = { tipo: "sistema"; dominioSistema: string } | { tipo: "proprio"; dominioProprio: string };

export interface PortalTotvsSpec {
  tbc: string;
  usuario: string;
  codColigada: string;
  codFilial: string;
  codSistema: string;
  codTipoCurso: string;
}

export interface PortalOverviewSpec {
  idPortal: string;
  geral: PortalGeralSpec;
  consultas: PortalConsultaSpec[];
  scripts: PortalScriptSpec;
  integracoes: PortalIntegracaoSpec[];
  seguranca: PortalSegurancaCampoSpec[];
  dominio?: PortalDominioSpec;
  totvs: PortalTotvsSpec;
  warnings: string[];
}

export interface PortalProcessRef {
  id: string;
  identifier: string;
  name: string;
  /** Portal the process was read from — set by runs that may cover several portals. */
  portal?: { id: string; title: string };
}

export type PortalProcessDocStatus = "pending" | "loading" | "done" | "error";

export interface PortalProcessDocState {
  ref: PortalProcessRef;
  status: PortalProcessDocStatus;
  progress?: { done: number; total: number };
  doc?: DocumentacaoPS;
  warnings: string[];
  error?: string;
}

/** Readable "where this trail lives" path (Etapa > Passo > Item > ...), in builder order — used
 *  both to show "onde isso está" and to group/sort trails in the UI/exports. */
export interface TrilhaBreadcrumb {
  etapa: string;
  passo?: string;
  /** Nested agrupamento path leading to the element (e.g. ["Agrupamento Endereço", "CEP"]). */
  itens?: string[];
  /** Present only when the trail belongs to a botão's own ação or encaminhamento. */
  botao?: string;
  acao?: string; // e.g. "[2] Realizar consulta"
  encaminhamento?: string; // e.g. "Abrir pop-up → Confirmação"
}

export type TrilhaTipo =
  | "logica-elemento" // Mostrar/Ocultar etapa, item, componente, campo
  | "logica-acao" // Executar/Não executar ação de botão ou encaminhamento
  | "origem-consulta-sql" // ConsultaSqlSpec (etapa/passo/popup) ou FonteDadosSpec (ação de botão)
  | "origem-campo-totvs" // CampoDados.opcoesPredefinidas.fonte === "TOTVS"
  | "origem-externa"; // CampoDados.fonteExterna configurado

/** A LOGIC trail (mostrar/ocultar/executar) — start = breadcrumb of where the rule is configured,
 *  middle = `logica` (regras + condição), end = the element the rule affects (a display/execution
 *  rule always decides the visibility/execution of its OWN element, never a different one). */
export interface TrilhaLogica {
  tipo: "logica-elemento" | "logica-acao";
  breadcrumb: TrilhaBreadcrumb;
  /** Name of the affected etapa/item/ação/encaminhamento — shown as the trail's end. */
  elementoAfetado: string;
  logica: LogicaSpec;
}

/** A DATA ORIGIN trail — start = breadcrumb of where the field/ação sits, middle = the source
 *  detail (a real TOTVS query, a campo's own "fonte TOTVS" flag, or an external API), end = the
 *  campo/ação that receives the value. */
export type TrilhaOrigem =
  | {
      tipo: "origem-consulta-sql";
      breadcrumb: TrilhaBreadcrumb;
      elementoAlimentado: string;
      /** Where the query is actually configured/returns to, e.g. "Etapa", "Passo", "Pop-up",
       *  "Ação de botão", "Consulta do portal", "Integração do portal". */
      configuradaEm: string;
      consultaSql?: ConsultaSqlSpec;
      fonteDados?: FonteDadosSpec;
    }
  | {
      tipo: "origem-campo-totvs";
      breadcrumb: TrilhaBreadcrumb;
      elementoAlimentado: string;
      opcoesPredefinidas: NonNullable<CampoDados["opcoesPredefinidas"]>;
    }
  | {
      tipo: "origem-externa";
      breadcrumb: TrilhaBreadcrumb;
      elementoAlimentado: string;
      fonteExterna: NonNullable<CampoDados["fonteExterna"]>;
    };

export type TrilhaEntry = TrilhaLogica | TrilhaOrigem;

/** Result of the logic-trail transformer for a single processo seletivo. */
export interface LogicTrailDoc {
  tituloPortal: string;
  idPs: string;
  trilhas: TrilhaEntry[];
}
