import { DEFAULT_DOC_OPTIONS, type AcaoBotaoSpec, type CampoDetalhado, type ColunaDataserverSpec, type ConsultaSqlSpec, type DocOptions, type DocumentacaoPS, type EncaminhamentoSpec, type EtapaSpec, type FonteDadosSpec, type ItemSpec, type LogicaSpec, type ParametroAcaoSpec, type PopupSpec, type PortalOverviewSpec, type RegraLogicaItem, type StyleConfig } from "./types";
import { acaoNome, encaminhamentoNome, groupByDetail, isItemDetailed } from "./doc-options";
import { detectLang } from "./code-highlight";
import { HIDDEN_GROUP_HINT, HIDDEN_GROUP_SUFFIX, hiddenGroupReason } from "./hidden-group";
import { RB33_SECTION, docSubtitle, etapaIdLine } from "./rb33-format";
import { esc, rb33Code, rb33Ctx, rb33Fragment, rb33Heading, rb33Label, rb33Notes, rb33Section, rb33Title, type Rb33Ctx } from "./rb33-kit/html";
import { rb33Page } from "./rb33-kit/page";

/** HTML of the "Detalhado" documentation and of the portal overview, in the RB-33 look
 *  (`rb33-kit`): "inline" for the preview and "Copiar para Google Docs", "class" for `.html`. */

/** Amber " — campos ocultos" badge appended to a hidden agrupamento's name. */
function hiddenBadgeHtml(item: ItemSpec, c: Rb33Ctx): string {
  return hiddenGroupReason(item) ? ` <span${c.a("tagHidden")}>— ${HIDDEN_GROUP_SUFFIX} (${HIDDEN_GROUP_HINT})</span>` : "";
}

/** A resolved field ref reads "Label (id)" (`formatFieldRef`) — bolds the whole thing, italicizing
 *  just the trailing "(id)" when present, e.g. `<strong>Label <em>(id)</em></strong>`, per explicit
 *  instruction. Falls back to bolding the whole string when there's no trailing "(id)" (unresolved
 *  fallbacks like "(campo não identificado)"). */
function fieldRefHtml(campo: string): string {
  const m = campo.match(/^(.+) (\(\d+\))$/);
  if (m) return `<strong>${esc(m[1])} <em>${esc(m[2])}</em></strong>`;
  return `<strong>${esc(campo)}</strong>`;
}


/** One condition, arrow-separated per explicit instruction ("ficha" format): campo → regra →
 *  valor, all three bold — valor omitted for rule ids that don't take one (É desconhecido/É
 *  conhecido). */
function logicaItemHtml(l: RegraLogicaItem): string {
  const valorHtml = l.valor !== undefined ? ` → <strong>${esc(l.valor)}</strong>` : "";
  return `${fieldRefHtml(l.campo)} → <strong>${esc(l.regra)}</strong>${valorHtml}`;
}

const sim = (v: boolean | undefined) => (v ? "Sim" : "Não");

const CATEGORIA_LABEL: Record<ItemSpec["categoria"], string> = {
  campo: "Campo",
  texto: "Texto",
  agrupamento: "Agrupamento",
  botao: "Botão",
  cep: "Componente de CEP",
  html: "Componente HTML",
  upload: "Componente de Upload",
  componente: "Componente",
};

/** Every block of the Detalhado model for one skin.
 *
 *  Heading hierarchy (role-based, not depth-based): h1 processo seletivo, h2 etapa, h3 passo,
 *  h4 componente, h5 campo, h6 each campo/componente's own property groups (Identificação/
 *  Básico/Validação/Dados/Propriedades/Vínculos for a campo; Geral/Personalização/Alinhamento/
 *  Ações/Configuração for a componente). Every value is highlighted in `<strong>` — code-like
 *  values (regex, custom-validation JS, HTML/CSS/JS component content) go in `<code>` instead. */
function detalhado(c: Rb33Ctx, opts: DocOptions) {
  /** "Label: <strong>value</strong>" — the highlighted-value line format used everywhere. */
  const kv = (label: string, value: string) => `${esc(label)}: <strong>${esc(value)}</strong>`;
  const kvCode = (label: string, value: string) => `${esc(label)}: <code${c.a("queryCode")}>${esc(value)}</code>`;

  /** One `<li>` per sub-item — used for the handful of places that still need list nesting
   *  *within* one h6 section (e.g. each validation rule's own Mensagem/Valor/Inverter). */
  function subList(items: (string | null | undefined | false)[]): string {
    const filtered = items.filter((i): i is string => !!i);
    return filtered.length > 0 ? `<ul${c.a("ul")}>${filtered.map((i) => `<li${c.a("li")}>${i}</li>`).join("")}</ul>` : "";
  }

  function h6(title: string, innerHtml: string): string {
    if (!innerHtml) return "";
    return `<h6${c.a("subLabel")}>${esc(title)}</h6>${innerHtml}`;
  }

  /** Every mention of "Lógica"/"Condição" renders in the builder's own "ficha" format, per explicit
   *  instruction: a header line "Ação: X → Condição: Y" (the logic's own `action_logic_id`/
   *  `condition_logic_id`), followed by one nested bullet per rule. Returns a fragment meant to be
   *  used as ONE list item's content (nest it in `subList([...])` when it needs to be its own
   *  bullet under a heading, e.g. `h6("Lógica", subList([logicaSpecHtml(spec)]))`). */
  function logicaSpecHtml(spec: LogicaSpec | undefined): string {
    if (!spec || spec.regras.length === 0) return "";
    const header = `${esc("Ação")}: <strong>${esc(spec.acao ?? "não identificada")}</strong> → ${esc("Condição")}: <strong>${esc(spec.condicao ?? "não identificada")}</strong>`;
    return `${header}${subList(spec.regras.map(logicaItemHtml))}`;
  }

  /** An encaminhamento's "Destino" — a "Campo do sistema"/"Valor fixo" destino (Link externo) only
   *  bolds its own value, not the "Campo do sistema:"/"Valor fixo:" prefix (per explicit
   *  instruction: "Destino: Valor fixo: **URL**", not the whole string bold); every other destino
   *  kind (etapa/página/pop-up name, etc.) keeps the previous fully-bold `kv` rendering. */
  function destinoHtml(destino: string): string {
    for (const prefixo of ["Campo do sistema: ", "Valor fixo: "]) {
      if (destino.startsWith(prefixo)) return `${esc("Destino")}: ${esc(prefixo)}<strong>${esc(destino.slice(prefixo.length))}</strong>`;
    }
    return kv("Destino", destino);
  }

  /** codConsulta/codSistema/codColigada + cache/frequência + contexto — never lists the fields a
   *  query returns, only the query's own configuration. When unconfigured, renders nothing at all
   *  (per explicit instruction — the "Não há sentença SQL configurada" message is reserved for the
   *  etapa/passo's own "Fonte de dados" section, via `consultaSqlHtml`, not for a button ação). */
  function fonteDadosHtml(fonte: FonteDadosSpec): string {
    if (!fonte.configurada) return "";
    const temContexto = fonte.contexto.length > 0;
    return (
      `<p${c.a("btnTitle")}><strong>Fonte de dados</strong></p>` +
      subList([
        kv("Coligada", fonte.codColigada),
        kv("Sistema", fonte.codSistema),
        kv("Consulta", fonte.codConsulta),
        kv("Cache", sim(fonte.usaCache)),
        fonte.usaCache ? kv("Frequência do cache", fonte.frequenciaCache ?? "não informada") : null,
        kv("Contexto", sim(temContexto)),
        temContexto ? `${esc("Parâmetros do contexto")}${subList(fonte.contexto.map((c) => (c.campoVinculado ? kv(c.nome, c.campoVinculado) : esc(c.nome))))}` : null,
      ])
    );
  }

  /** The real configured SQL query of an etapa/passo (`get-stage-querys`/`step/querys`) — same
   *  "Não há sentença SQL configurada" text as `fonteDadosHtml` when unconfigured; otherwise lists
   *  Coligada/Sistema/Consulta/Cache(+frequência)/Parâmetros, reusing `parametrosHtml`. */
  function consultaSqlHtml(titulo: string, consulta: ConsultaSqlSpec): string {
    if (!consulta.configurada) return `${rb33Label(c, titulo, "h4")}<p${c.a("body")}>Não há sentença SQL configurada</p>`;
    return (
      rb33Label(c, titulo, "h4") +
      subList([
        kv("Coligada", consulta.codColigada),
        kv("Sistema", consulta.codSistema),
        kv("Consulta", consulta.codConsulta),
        kv("Cache", sim(consulta.usaCache)),
        consulta.usaCache ? kv("Frequência do cache", consulta.frequenciaCache ?? "não informada") : null,
        parametrosHtml(consulta.parametros),
      ])
    );
  }

  /** `label` is "Contexto" for Dataservers/Processos (Salvar dados/Executar processo) — every
   *  other action type calls this the same table "Parâmetros", per explicit instruction. */
  function parametrosHtml(parametros: ParametroAcaoSpec[], label = "Parâmetros"): string {
    return `${kv(label, sim(parametros.length > 0))}${subList(
      parametros.map(
        (p) =>
          `${esc(p.nome)} - ${esc(p.tipo)}${subList([
            p.tipo === "Campo do sistema" && p.campoSistema ? kv("Campo do sistema", p.campoSistema) : null,
            p.tipo === "Valor fixo" && p.valorFixo !== undefined ? kv("Valor fixo", p.valorFixo) : null,
          ])}`
      )
    )}`;
  }

  function colunasHtml(colunas: ColunaDataserverSpec[]): string | null {
    if (colunas.length === 0) return null;
    return `${esc("Colunas")}${subList(colunas.map((c) => kv(`${c.coluna}${c.tabela ? ` (${c.tabela})` : ""}`, c.correspondente)))}`;
  }

  /** One action per the user's exact target format — the fields shown depend on `tipoAcao`:
   *  Realizar Consulta shows its own código/campos vinculados/parâmetros (and NO Fonte de dados
   *  block, since that's already this); Salvar Dados/Executar processo show the dataserver +
   *  Coluna/Tabela/Correspondente table; Ação Rubeus shows campos configurados + eventos + pessoa
   *  vinculada, no parâmetros table. */
  function acaoHtml(acao: AcaoBotaoSpec): string {
    const header = `[${acao.ordem}] Tipo da ação: <strong>${esc(acao.tipoAcao)}</strong>${acao.ativada ? "" : ` <span${c.a("tagHidden")}>[desativada]</span>`}`;
    const condicao = logicaSpecHtml(acao.logica) || null;

    let body: (string | null)[];
    if (acao.tipoAcao === "Realizar consulta") {
      body = [
        kv("Código da consulta", acao.acaoParametrizada ?? "não identificado"),
        `${kv("Possui campo vinculado", sim(acao.camposConfigurados.length > 0))}${
          acao.camposConfigurados.length > 0 ? subList([`${esc("Campos")}${subList(acao.camposConfigurados.map((c) => esc(c)))}`]) : ""
        }`,
        parametrosHtml(acao.parametros),
      ];
    } else if (acao.tipoAcao === "Salvar dados" || acao.tipoAcao === "Executar processo") {
      body = [kv("Dataserver", acao.dataserver ?? "não identificado"), acao.colunas ? colunasHtml(acao.colunas) : null, parametrosHtml(acao.parametros, "Contexto")];
    } else if (acao.tipoAcao === "Ação Rubeus") {
      body = [
        acao.camposConfigurados.length > 0 ? `${esc("Campos configurados")}${subList(acao.camposConfigurados.map((c) => esc(c)))}` : null,
        acao.eventos && acao.eventos.length > 0
          ? `${esc("Eventos")}${subList(acao.eventos.map((e) => `<strong>${esc(e.codigo)} - ${esc(e.descricao ?? "(evento não identificado)")}</strong>`))}`
          : null,
        acao.pessoaVinculada
          ? `${esc("Pessoa vinculada")}${subList([
              kv("Identificador do contato", acao.pessoaVinculada.identificadorContato ?? "não informado"),
              acao.pessoaVinculada.tipoContato ? kv("Tipo do contato", acao.pessoaVinculada.tipoContato) : null,
              kv("Altera contato principal", sim(acao.pessoaVinculada.alterarContatoPrincipal)),
            ])}`
          : null,
      ];
    } else {
      body = [acao.camposConfigurados.length > 0 ? `${esc("Campos configurados")}${subList(acao.camposConfigurados.map((c) => esc(c)))}` : null, parametrosHtml(acao.parametros)];
    }

    const children = subList([acao.mensagemErro ? kv("Mensagem de erro", acao.mensagemErro) : null, ...body, condicao]);
    const fonte = acao.fonteDados !== undefined ? fonteDadosHtml(acao.fonteDados) : "";
    return `<li${c.a("li")}>${header}${children}${fonte}</li>`;
  }

  /** A pop-up's own full config (`GET /api/popups/{id}`) — Nome/Permite fechar/Altura e Largura
   *  máxima, its own configured SQL query (`GET /api/popups/querys/{id}`, same shape as a
   *  stage/step's own), then its `content` rendered exactly like a passo's own items (starting
   *  fresh at depth 0, since a pop-up is a self-contained screen), per explicit instruction. */
  function popupHtml(popup: PopupSpec): string {
    const config = subList([
      kv("Nome", popup.nome),
      kv("Permite fechar", sim(popup.permiteFechar)),
      kv("Altura máxima", popup.alturaMaxima ?? "Altura máxima não definida"),
      kv("Largura máxima", popup.larguraMaxima ?? "Largura máxima não definida"),
    ]);
    const fonteDados = consultaSqlHtml("Fonte de dados do pop-up", popup.consultaSql);
    const conteudo = itemsParts(popup.itens, 0).join("");
    return `${esc("Pop-up")}${config}${fonteDados}${conteudo}`;
  }

  function encaminhamentoHtml(enc: EncaminhamentoSpec): string {
    const condicao = logicaSpecHtml(enc.logica) || null;
    const destino = enc.destino !== enc.tipo ? `${destinoHtml(enc.destino)}${enc.novaAba ? " (nova aba)" : ""}` : enc.novaAba ? kv("Nova aba", "Sim") : "";
    const popup = enc.popupDetalhe ? popupHtml(enc.popupDetalhe) : null;
    return `<li${c.a("li")}>${kv("Tipo", enc.tipo)}${subList([destino || null, enc.parametros && enc.parametros.length > 0 ? parametrosHtml(enc.parametros) : null, condicao, popup])}</li>`;
  }

  function validacaoHtml(v: CampoDetalhado["validacoes"][number]): string {
    const isRegex = v.tipo.toLowerCase().includes("regular");
    const children = subList([
      v.mensagem ? kv("Mensagem", v.mensagem) : null,
      v.valor ? (isRegex ? kvCode("Valor", v.valor) : kv("Valor", v.valor)) : null,
      v.inverter !== undefined ? kv("Inverter", sim(v.inverter)) : null,
      v.codigo ? `${esc("Código")}${rb33Code(c, v.codigo, "javascript")}` : null,
    ]);
    return `<li${c.a("li")}>${kv(v.tipo, sim(v.ativado))}${children}</li>`;
  }

  /** A campo's own detail — Identificação/Básico/Multivalorado/Validação/Dados/Propriedades/
   *  Vínculos, each its own `<h6>`. */
  function campoDetalhesHtml(detalhes: CampoDetalhado): string {
    const id = detalhes.identidade;
    const b = detalhes.basico;
    const dd = detalhes.dados;

    const identidade = h6(
      "Identificação",
      subList([
        kv("Tipo", id.tipoCampo),
        id.tabelaProcessoSeletivo ? kv("Tabela do processo seletivo", id.tabelaProcessoSeletivo) : null,
        kv("Multivalorado", sim(id.multivalorado)),
        id.integracaoRubeus ? `${kv("Integração Rubeus", sim(id.integracaoRubeus.ativada))}${id.integracaoRubeus.ativada ? subList([kv("Tabela | Coluna", `${id.integracaoRubeus.tabela ?? ""} | ${id.integracaoRubeus.coluna ?? ""}`)]) : ""}` : null,
        id.integracaoTotvs
          ? `${kv("Integração TOTVS", sim(id.integracaoTotvs.ativada))}${id.integracaoTotvs.ativada ? subList([kv("Tabela.Campo", `${id.integracaoTotvs.tabela ?? ""}.${id.integracaoTotvs.campo ?? ""}`), id.integracaoTotvs.nomeAlternativo ? kv("Nome alternativo", id.integracaoTotvs.nomeAlternativo) : null]) : ""}`
          : null,
      ])
    );

    const basico = h6(
      "Básico",
      subList([
        b.rotulo ? kv("Rótulo", b.rotulo) : null,
        b.placeholder ? kv("Placeholder", b.placeholder) : null,
        b.posicaoRotulo ? kv("Posição do rótulo", b.posicaoRotulo) : null,
        b.transformarTexto ? kv("Transformar texto", b.transformarTexto) : null,
        b.descricao ? kv("Descrição", b.descricao) : null,
        b.dica ? kv("Dica", b.dica) : null,
        b.mascara ? kv("Máscara", b.mascara) : null,
        b.sufixo ? kv("Sufixo", b.sufixo) : null,
        b.prefixo ? kv("Prefixo", b.prefixo) : null,
        b.classeCss ? kvCode("Classe CSS", b.classeCss) : null,
        kv("Desabilitar", sim(b.desabilitar)),
        kv("Esconder", sim(b.esconder)),
        kv("Esconder rótulo", sim(b.esconderRotulo)),
      ])
    );

    const multivalorado = detalhes.multivalorado
      ? h6(
          "Multivalorado",
          subList([
            detalhes.multivalorado.minOpcoes != null ? kv("Mínimo de opções", String(detalhes.multivalorado.minOpcoes)) : null,
            detalhes.multivalorado.maxOpcoes != null ? kv("Máximo de opções", String(detalhes.multivalorado.maxOpcoes)) : null,
          ])
        )
      : "";

    const validacoes = detalhes.validacoes.length > 0 ? h6("Validação", `<ul${c.a("ul")}>${detalhes.validacoes.map(validacaoHtml).join("")}</ul>`) : "";

    const dadosItems: string[] = [];
    if (dd.tipoValorPadrao) dadosItems.push(kv(`Valor padrão (${dd.tipoValorPadrao})`, dd.valorPadrao ?? ""));
    if (dd.fonteExterna) {
      dadosItems.push(
        `${esc("Fonte externa")}${subList([
          kv("Tipo de envio", dd.fonteExterna.tipoEnvio ?? "não informado"),
          kv("Link", dd.fonteExterna.link ?? "não informado"),
          kv("Salva automaticamente", sim(dd.fonteExterna.salvaAutomaticamente)),
          kv("Envia parâmetros", sim(dd.fonteExterna.enviaParametros)),
          dd.fonteExterna.parametros.length > 0 ? `${esc("Parâmetros")}${subList(dd.fonteExterna.parametros.map((p) => (p.campoVinculado ? kv(p.nome, p.campoVinculado) : esc(p.nome))))}` : null,
        ])}`
      );
    }
    if (dd.opcoesPredefinidas?.ativado) {
      dadosItems.push(
        `${kv("Opções predefinidas", "Ativado")}${subList([
          kv("Fonte", dd.opcoesPredefinidas.fonte ?? "não identificada"),
          kv("Consulta SQL configurada", sim(dd.opcoesPredefinidas.consultaConfigurada)),
          dd.opcoesPredefinidas.opcoesManuais ? `${esc("Opções manuais")}${subList(dd.opcoesPredefinidas.opcoesManuais.map((o) => kv(o.label, o.value)))}` : null,
        ])}`
      );
    } else {
      dadosItems.push(kv("Opções predefinidas", "Desativado"));
    }
    dadosItems.push(kv("Somente leitura", sim(dd.somenteLeitura)));
    const dados = h6("Dados", subList(dadosItems));

    const propriedadesEntries = Object.entries(detalhes.propriedades);
    const propriedades = propriedadesEntries.length > 0 ? h6("Propriedades", subList(propriedadesEntries.map(([k, v]) => kv(k, v)))) : "";
    const vinculos = detalhes.vinculos.length > 0 ? h6("Vínculos", subList(detalhes.vinculos.map((v) => esc(v)))) : "";

    return `${identidade}${basico}${multivalorado}${validacoes}${dados}${propriedades}${vinculos}`;
  }

  /** "Não" to "Gerar detalhes das ações do botão": just each ação/encaminhamento's name, with its
   *  own logic nested — the logic is always documented. */
  function acaoNomeHtml(acao: AcaoBotaoSpec): string {
    const off = acao.ativada ? "" : ` <span${c.a("tagHidden")}>[desativada]</span>`;
    return `<li${c.a("li")}>${esc(acaoNome(acao))}${off}${acao.logica ? subList([logicaSpecHtml(acao.logica)]) : ""}</li>`;
  }

  function encaminhamentoNomeHtml(enc: EncaminhamentoSpec): string {
    return `<li${c.a("li")}>${esc(encaminhamentoNome(enc))}${enc.logica ? subList([logicaSpecHtml(enc.logica)]) : ""}</li>`;
  }

  /** A botão's "Ações" block — full detail or names only, per `opts.detalhesAcoesBotao`. Used by
   *  both the detailed botão (under its "Ações" h6) and the compact one (nested in its bullet). */
  function botaoAcoesHtml(item: ItemSpec): string {
    const detalhe = opts.detalhesAcoesBotao;
    const primeiro = (item.acoesPrimeiroPlano ?? []).map(detalhe ? acaoHtml : acaoNomeHtml).join("");
    const segundo = (item.acoesSegundoPlano ?? []).map(detalhe ? acaoHtml : acaoNomeHtml).join("");
    const encaminhamentos = (item.encaminhamentos ?? []).map(detalhe ? encaminhamentoHtml : encaminhamentoNomeHtml).join("");
    return (
      subList([kv("Salvar dados", sim(item.salvaDados))]) +
      (primeiro ? `<p${c.a("btnTitle")}><strong>Primeiro plano (síncrono)</strong></p><ul${c.a("ul")}>${primeiro}</ul>` : "") +
      (segundo ? `<p${c.a("btnTitle")}><strong>Segundo plano (assíncrono)</strong></p><ul${c.a("ul")}>${segundo}</ul>` : "") +
      subList([kv("Fechar pop-up", sim(item.fecharPopup))]) +
      `<p${c.a("btnTitle")}><strong>Encaminhar usuário</strong></p>` +
      subList([kv("Redireciona", sim(item.redirecionaUsuario))]) +
      (encaminhamentos ? `<ul${c.a("ul")}>${encaminhamentos}</ul>` : "")
    );
  }

  /** "Não" to the item's "Gerar detalhes" question: one bullet "Categoria: Nome" with its logic
   *  nested (always kept). A compact agrupamento nests its compact children; detailed children
   *  come back in `after`, rendered as headings right after the list. A compact botão still lists
   *  its ações (per `opts.detalhesAcoesBotao`, which is independent). */
  function compactItem(item: ItemSpec, depth: number): { li: string; after: string[] } {
    const after: string[] = [];
    const children: string[] = [];
    if (item.logica && item.logica.regras.length > 0) children.push(`${esc("Lógica")}${subList([logicaSpecHtml(item.logica)])}`);
    if (item.categoria === "agrupamento") {
      for (const child of item.filhos ?? []) {
        if (isItemDetailed(child, opts)) after.push(itemHtml(child, depth + 1));
        else {
          const nested = compactItem(child, depth + 1);
          children.push(nested.li);
          after.push(...nested.after);
        }
      }
    }
    if (item.categoria === "botao") children.push(`${esc("Ações")}${botaoAcoesHtml(item)}`);
    const li = `${esc(CATEGORIA_LABEL[item.categoria])}: ${fieldRefHtml(item.nome)}${hiddenBadgeHtml(item, c)}${subList(children)}`;
    return { li, after };
  }

  /** Renders a list of sibling items: detailed ones as today (`itemHtml`), runs of compact ones as
   *  one bullet list. One entry per block, so the passo can keep pushing them one per line. */
  function itemsParts(items: ItemSpec[], depth: number): string[] {
    const out: string[] = [];
    for (const run of groupByDetail(items, opts)) {
      if (run.detailed) {
        out.push(...run.items.map((item) => itemHtml(item, depth)));
        continue;
      }
      const compact = run.items.map((item) => compactItem(item, depth));
      out.push(subList(compact.map((c) => c.li)));
      for (const c of compact) out.push(...c.after);
    }
    return out;
  }

  /** Renders one item as its own heading — depth-based, per explicit instruction: a top-level item
   *  (direct child of a passo) is `<h4>`, an item nested one level inside another component (e.g. a
   *  field/component inside an agrupamento) is `<h5>`, and anything deeper is `<h6>` (the deepest
   *  level named here — capped there rather than growing past it) — followed by its own property
   *  groups (still fixed `<h6>` sections, e.g. "Geral"/"Personalização"), then — for an agrupamento
   *  — its children right after, one depth level deeper. */
  function itemHtml(item: ItemSpec, depth = 0): string {
    const tag = depth <= 0 ? "h4" : depth === 1 ? "h5" : "h6";
    const heading = `<${tag}${c.a("itemTitle")}>${esc(CATEGORIA_LABEL[item.categoria])}: ${esc(item.nome)}${hiddenBadgeHtml(item, c)}</${tag}>`;
    const totvs = item.integracaoTotvs && item.categoria !== "campo" ? [item.integracaoTotvs.tabela, item.integracaoTotvs.campo, item.integracaoTotvs.sentenca].filter(Boolean).join(".") : "";

    switch (item.categoria) {
      case "campo":
        return heading + (item.detalhes ? campoDetalhesHtml(item.detalhes) : "");
      case "texto": {
        const geral = subList([
          kv("Conteúdo", item.conteudoHtml ?? ""),
          item.classeCss ? kvCode("Classe CSS", item.classeCss) : null,
          logicaSpecHtml(item.logica) || null,
        ]);
        return heading + h6("Geral", geral);
      }
      case "agrupamento": {
        const motivoOculto = hiddenGroupReason(item);
        const geral = subList([
          motivoOculto ? kv("Agrupamento de campos ocultos", `Sim (${motivoOculto})`) : null,
          item.classeCss ? kvCode("Classe CSS", item.classeCss) : null,
          totvs ? kv("TOTVS", totvs) : null,
          item.cssCodigo ? `${esc("CSS")}${rb33Code(c, item.cssCodigo, "css")}` : null,
        ]);
        const campos =
          item.camposAgrupados && item.camposAgrupados.length > 0
            ? subList(
                item.camposAgrupados.map(
                  (c) => `${fieldRefHtml(c.nome)}${c.logica ? subList([logicaSpecHtml(c.logica)]) : ""}`
                )
              )
            : "";
        const background = item.background
          ? `${esc("Background")}${subList([
              item.background.tipo ? kv("Tipo", item.background.tipo) : null,
              item.background.cor ? kv("Cor", item.background.cor) : null,
              item.background.possuiImagemVinculada ? kv("Possui imagem vinculada", "Sim") : null,
            ])}`
          : null;
        const personalizacao = subList([item.padding ? kv("Padding", item.padding) : null, item.larguraMaxima ? kv("Largura máxima", item.larguraMaxima) : null, background]);
        const alinhamento = item.alinhamento
          ? subList([
              item.alinhamento.direcao ? kv("Direção", item.alinhamento.direcao) : null,
              item.alinhamento.horizontal ? kv("Alinhamento horizontal", item.alinhamento.horizontal) : null,
              item.alinhamento.vertical ? kv("Alinhamento vertical", item.alinhamento.vertical) : null,
            ])
          : "";
        const logica = item.logica ? subList([logicaSpecHtml(item.logica)]) : "";
        const filhos = itemsParts(item.filhos ?? [], depth + 1).join("");
        return heading + h6("Geral", geral) + h6("Conteúdo", campos) + h6("Personalização", personalizacao) + h6("Alinhamento", alinhamento) + h6("Lógica", logica) + filhos;
      }
      case "botao": {
        const geral = subList([item.nomeComponente ? kv("Nome do componente", item.nomeComponente) : null, item.classeCss ? kvCode("Classe CSS", item.classeCss) : null]);
        const personalizacao = subList([
          kv("Título do botão", item.nome),
          kv("Tema do botão", item.tema ?? "padrão"),
          kv("Cor", `${item.corBotao ?? "padrão"}${item.usaCorInstitucional ? " (institucional)" : ""}`),
          kv("Cor do texto", item.corTexto ?? "padrão"),
          kv("Ícone", sim(item.temIcone)),
          kv("Escondido", sim(item.escondido)),
        ]);
        return heading + h6("Geral", geral) + h6("Personalização", personalizacao) + h6("Ações", botaoAcoesHtml(item));
      }
      case "cep": {
        const geral = subList([item.classeCss ? kvCode("Classe CSS", item.classeCss) : null]);
        const configuracao = subList([kv("Campo vinculado", item.campoCepVinculado ?? "(não identificado)"), kv("Editável", sim(item.editavel))]);
        return heading + h6("Geral", geral) + h6("Configuração", configuracao);
      }
      case "html": {
        const geral = subList([kv("Tipo", item.tipoHtml === "script" ? "Script" : "HTML"), item.classeCss ? kvCode("Classe CSS", item.classeCss) : null]);
        const conteudo = rb33Code(c, item.conteudoHtml ?? "", detectLang(item.conteudoHtml ?? "", item.tipoHtml));
        return heading + h6("Geral", geral) + h6("Conteúdo", conteudo);
      }
      case "upload": {
        const geral = subList([item.classeCss ? kvCode("Classe CSS", item.classeCss) : null]);
        const alvos = (item.camposVinculadosUpload ?? []).map((a) => kv(a.papel, a.campo));
        const configuracao = subList([kv("Tamanho máximo", `${item.tamanhoMaximoMb ?? "?"}MB`), kv("Múltiplos arquivos", sim(item.multiplosArquivos)), ...alvos]);
        return heading + h6("Geral", geral) + h6("Configuração", configuracao);
      }
      default: {
        const geral = subList([kv("Tipo", item.tipo), item.classeCss ? kvCode("Classe CSS", item.classeCss) : null]);
        return heading + h6("Geral", geral);
      }
    }
  }

  return { kv, subList, logicaSpecHtml, consultaSqlHtml, itemsParts, campoDetalhesHtml };
}

function etapaHtml(etapa: EtapaSpec, index: number, c: Rb33Ctx, opts: DocOptions, docKey: string): string {
  const d = detalhado(c, opts);
  const body: string[] = [];
  body.push(rb33Label(c, "Lógica de exibição", "h4"));
  body.push(etapa.logicaExibicao.regras.length > 0 ? d.subList([d.logicaSpecHtml(etapa.logicaExibicao)]) : `<p${c.a("body")}>Nenhuma restrição de exibição identificada.</p>`);
  body.push(rb33Label(c, "Descrição", "h4"));
  body.push(`<p${c.a("body")}>${esc(etapa.descricao)}</p>`);
  body.push(d.consultaSqlHtml("Fonte de dados da etapa", etapa.consultaSql));

  for (const passo of etapa.passos) {
    body.push(`<h3${c.a("stepName")}>Passo: ${esc(passo.nome)}</h3>`);
    body.push(d.consultaSqlHtml("Fonte de dados do passo", passo.consultaSql));
    body.push(...d.itemsParts(passo.itens, 0));
  }

  if (etapa.feedbacks.length > 0) {
    body.push(rb33Label(c, "Feedbacks", "h4"));
    const items = etapa.feedbacks
      .map((f, i) => `<li${c.a("li")}>Feedback ${i + 1} (${esc(f.nome)})${f.conclusivo ? " <strong>[conclusivo]</strong>" : ""}: <strong>${esc(f.condicao)}</strong></li>`)
      .join("");
    body.push(`<ul${c.a("ul")}>${items}</ul>`);
  }

  const id = etapaIdLine(etapa);
  const content = body.filter(Boolean).join("\n");
  return rb33Section(
    c,
    `${docKey}-etapa-${etapa.id ?? index + 1}`,
    [
      rb33Heading(c, `Etapa: ${etapa.nome}`),
      id ? `<div${c.a("internalId")}>${esc(id)}</div>` : "",
      c.skin === "class" ? `<div class="section-body">${content}</div>` : content,
      rb33Notes(c, RB33_SECTION.notas),
    ]
      .filter(Boolean)
      .join("\n")
  );
}

function documentBody(doc: DocumentacaoPS, c: Rb33Ctx, opts: DocOptions, docKey: string): string {
  const etapas = doc.etapas.map((e, i) => etapaHtml(e, i, c, opts, docKey));
  return [rb33Title(c, doc.tituloPortal, docSubtitle(doc)), ...(etapas.length > 0 ? etapas : [`<p${c.a("muted")}>Nenhuma etapa ativa encontrada.</p>`])].join("\n");
}

/** Preview + "Copiar para Google Docs" payload, so what the user sees is exactly what gets pasted. */
export function renderDocumentHtml(doc: DocumentacaoPS, style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): string {
  return rb33Fragment(style, documentBody(doc, rb33Ctx("inline", style, opts.estiloCodigo), opts, "doc"));
}

/** Full `.html` page for one process or several (the index grouped by process). */
export function renderDetalhadoStandaloneHtml(docs: DocumentacaoPS[], style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS, pageTitle?: string): string {
  const c = rb33Ctx("class", style, opts.estiloCodigo);
  const single = docs.length === 1 ? docs[0].tituloPortal : undefined;
  return rb33Page({
    title: pageTitle ?? (single ? `${single} — Documentação técnica` : "Documentação técnica"),
    heading: single ?? "Documentação técnica",
    subheading: "Documentação técnica",
    docKey: docs.map((d) => `ps${d.idPs}`).join("-"),
    toc: docs.map((d) => ({
      title: single ? undefined : d.tituloPortal,
      links: d.etapas.map((e, i) => ({ id: `ps${d.idPs}-etapa-${e.id ?? i + 1}`, label: e.nome })),
    })),
    blocks: docs.map((d) => documentBody(d, c, opts, `ps${d.idPs}`)),
    style,
  });
}

/** A single field outside of any etapa/passo tree (the portal's "Campo de oferta de curso"/
 *  "Campo de local de oferta"), documented the same way as a normal campo. */
export function renderCampoDetalhadoHtml(detalhes: CampoDetalhado, style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): string {
  return detalhado(rb33Ctx("inline", style, opts.estiloCodigo), opts).campoDetalhesHtml(detalhes);
}

/** The portal-level documentation split into its top sections (Geral, Consultas TOTVS…), so the
 *  `.html` page can card and index each one. */
function portalSections(overview: PortalOverviewSpec, ctx: Rb33Ctx, opts: DocOptions): { id: string; titulo: string; html: string }[] {
  const d = detalhado(ctx, opts);
  const { kv, subList } = d;
  const sim = (v: boolean | undefined) => (v ? "Sim" : "Não");
  const sections: { titulo: string; parts: string[] }[] = [];
  let parts: string[] = [];
  const open = (titulo: string) => {
    parts = [];
    sections.push({ titulo, parts });
  };
  const { geral, consultas, scripts, integracoes, seguranca, dominio, totvs } = overview;

  open("Geral");
  parts.push(
    subList([
      kv("Título", geral.titulo),
      kv("Ativo", sim(geral.ativo)),
      geral.paginaEdicaoInscricao ? kv("Página de edição da inscrição", geral.paginaEdicaoInscricao.nome) : null,
      geral.paginaDetalhesUsuario ? kv("Página de detalhes do usuário", geral.paginaDetalhesUsuario.nome) : null,
      kv("Carregamento inteligente", geral.carregamentoInteligente ? "Ativado" : "Desativado"),
      kv("VLibras ativo", sim(geral.vlibrasAtivo)),
      kv("Cabeçalho ativo", sim(geral.cabecalhoAtivo)),
      geral.cabecalhoAtivo && geral.cabecalhoTexto ? kv("Texto do cabeçalho", geral.cabecalhoTexto) : null,
      geral.linkLogoff ? kv("Link de logoff", geral.linkLogoff) : null,
      kv("Título do select de inscrições", geral.tituloSelectInscricoes),
      kv("Título da barra de etapas", geral.tituloBarraEtapas),
      kv("Título da barra do portal do inscrito", geral.tituloBarraPortalInscrito),
    ])
  );

  if (geral.popupLgpd) {
    parts.push(rb33Label(ctx, "Pop-up LGPD", "h4"));
    parts.push(subList([kv("Nome", geral.popupLgpd.nome), kv("Permite fechar", sim(geral.popupLgpd.permiteFechar))]));
  }
  if (geral.campoRegistro) {
    parts.push(rb33Label(ctx, "Campo de código do registro", "h4"));
    parts.push(subList([kv("Campo", geral.campoRegistro.nome)]));
  }
  if (geral.campoOfertaCurso) {
    parts.push(rb33Label(ctx, "Campo de oferta de curso", "h4"));
    parts.push(opts.detalhesCampos ? d.campoDetalhesHtml(geral.campoOfertaCurso.detalhes) : subList([fieldRefHtml(geral.campoOfertaCurso.nome)]));
  }
  if (geral.campoLocalOferta) {
    parts.push(rb33Label(ctx, "Campo de local de oferta", "h4"));
    parts.push(opts.detalhesCampos ? d.campoDetalhesHtml(geral.campoLocalOferta.detalhes) : subList([fieldRefHtml(geral.campoLocalOferta.nome)]));
  }

  if (geral.camposDetalhesInscricao && geral.camposDetalhesInscricao.length > 0) {
    const rows = geral.camposDetalhesInscricao
      .map((f) => `<tr>${[f.nome, f.tipo, String(f.posicao), f.alias ?? "", f.valorFixo ?? "", f.campoSistema ?? ""].map((v) => `<td${ctx.skin === "inline" ? ctx.a("td") : ""}>${esc(v)}</td>`).join("")}</tr>`)
      .join("");
    const head = ["Nome", "Tipo", "Posição", "Alias", "Valor fixo", "Campo do sistema"].map((h) => `<th${ctx.skin === "inline" ? ctx.a("th") : ""}>${h}</th>`).join("");
    parts.push(rb33Label(ctx, "Campos dos detalhes da inscrição", "h4"));
    parts.push(`<table${ctx.a("table")}><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`);
  }

  open("Consultas TOTVS");
  if (consultas.length === 0) parts.push(`<p${ctx.a("body")}>Nenhuma consulta configurada.</p>`);
  for (const c of consultas) {
    parts.push(`<h4${ctx.a("itemTitle")}>${esc(c.codigo)} — ${esc(c.descricao)}</h4>`);
    parts.push(
      subList([
        kv("Coligada", c.coligada),
        kv("Sistema", c.sistema),
        kv("Ativa", sim(c.ativa)),
        kv("Cache", sim(c.usaCache)),
        c.usaCache ? kv("Frequência do cache", c.frequenciaCache ?? "não informada") : null,
        c.contexto && c.contexto.length > 0 ? `${esc("Contexto")}${subList(c.contexto.map((ctx) => (ctx.campoVinculado ? kv(ctx.nome, ctx.campoVinculado) : esc(ctx.nome))))}` : null,
        // Mesmo formato de `parametrosHtml` (usado nas Fontes de dados de etapa/passo e na ação
        // "Realizar consulta" do botão): "Parâmetros: Sim" seguido de um item por parâmetro —
        // "NOME - Tipo" e, aninhado, "Campo do sistema: **label (id)**"/"Valor fixo: **valor**".
        `${kv("Parâmetros", sim(c.parametros.length > 0))}${subList(
          c.parametros.map(
            (p) =>
              `${esc(p.nome)} - ${esc(p.tipo)}${subList([
                p.tipo === "Campo do sistema" && p.campoSistema ? kv("Campo do sistema", p.campoSistema) : null,
                p.tipo === "Valor fixo" && p.valorFixo !== undefined ? kv("Valor fixo", p.valorFixo) : null,
              ])}`
          )
        )}`,
      ])
    );
  }
  open("Scripts");
  parts.push(
    subList([
      scripts.gtagCode ? kv("Tag do Google Analytics", scripts.gtagCode) : null,
      kv("Script do Head usa cookies", sim(scripts.scriptHeadComCookies)),
      kv("Script do Body usa cookies", sim(scripts.scriptBodyComCookies)),
    ])
  );
  if (scripts.scriptHead) parts.push(`<p${ctx.a("btnTitle")}><strong>Script (Head)</strong></p>${rb33Code(ctx, scripts.scriptHead, detectLang(scripts.scriptHead, "html"))}`);
  if (scripts.scriptBody) parts.push(`<p${ctx.a("btnTitle")}><strong>Script (Body)</strong></p>${rb33Code(ctx, scripts.scriptBody, detectLang(scripts.scriptBody, "html"))}`);

  open("Integrações");
  parts.push(`<p${ctx.a("body")}>Consultas vinculadas ao portal a partir do app Integração TOTVS, na ordem configurada.</p>`);
  if (integracoes.length === 0) parts.push(`<p${ctx.a("body")}>Nenhuma integração configurada.</p>`);
  for (const i of integracoes) {
    parts.push(`<h4${ctx.a("itemTitle")}>[${i.posicao}] ${esc(i.query)} — ${esc(i.descricao)}</h4>`);
    parts.push(subList([kv("Coligada", i.coligada), kv("Sistema", i.sistema), i.tbc ? kv("TBC", i.tbc) : null, kv("Código externo (Integração TOTVS)", i.codigoExterno)]));
  }

  open("Segurança");
  parts.push(seguranca.length > 0 ? subList(seguranca.map((s) => kv(s.label, s.tipo))) : `<p${ctx.a("body")}>Nenhum campo de login configurado.</p>`);

  open("Domínio");
  parts.push(
    dominio
      ? subList([
          kv("Tipo", dominio.tipo === "sistema" ? "Domínio fornecido pelo sistema" : "Domínio próprio"),
          dominio.tipo === "sistema" ? kv("Domínio do sistema", dominio.dominioSistema) : kv("Domínio próprio", dominio.dominioProprio),
        ])
      : `<p${ctx.a("body")}>Domínio não configurado.</p>`
  );

  open("TOTVS");
  parts.push(
    subList([
      kv("TBC", totvs.tbc),
      kv("Usuário", totvs.usuario),
      kv("Coligada", totvs.codColigada),
      kv("Filial", totvs.codFilial),
      kv("Sistema", totvs.codSistema),
      kv("Tipo de curso", totvs.codTipoCurso),
    ])
  );

  if (overview.warnings.length > 0) {
    open("Avisos");
    parts.push(subList(overview.warnings));
  }

  return sections.map((section, index) => {
    const id = `portal${overview.idPortal}-secao-${index + 1}`;
    const content = section.parts.filter(Boolean).join("\n");
    const html = rb33Section(
      ctx,
      id,
      [rb33Heading(ctx, section.titulo), ctx.skin === "class" ? `<div class="section-body">${content}</div>` : content, rb33Notes(ctx, RB33_SECTION.notas)].filter(Boolean).join("\n")
    );
    return { id, titulo: section.titulo, html };
  });
}

const portalBody = (overview: PortalOverviewSpec, c: Rb33Ctx, sections: { html: string }[]) =>
  [rb33Title(c, overview.geral.nome, `portal_id ${overview.idPortal}`), ...sections.map((s) => s.html)].join("\n");

/** Preview + "Copiar para Google Docs" payload of the portal-level documentation. */
export function renderPortalOverviewHtml(overview: PortalOverviewSpec, style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): string {
  const c = rb33Ctx("inline", style, opts.estiloCodigo);
  return rb33Fragment(style, portalBody(overview, c, portalSections(overview, c, opts)));
}

/** Full `.html` page of the portal-level documentation. */
export function renderPortalOverviewStandaloneHtml(overview: PortalOverviewSpec, style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): string {
  const c = rb33Ctx("class", style, opts.estiloCodigo);
  const sections = portalSections(overview, c, opts);
  return rb33Page({
    title: `${overview.geral.nome} — Documentação do portal`,
    heading: overview.geral.nome,
    subheading: "Documentação do portal",
    docKey: `portal${overview.idPortal}`,
    toc: [{ links: sections.map((s) => ({ id: s.id, label: s.titulo })) }],
    blocks: [portalBody(overview, c, sections)],
    style,
  });
}
