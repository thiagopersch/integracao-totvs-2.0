import { Paragraph, Table, TextRun } from "docx";
import { DEFAULT_DOC_OPTIONS, type AcaoBotaoSpec, type CampoDetalhado, type ColunaDataserverSpec, type ConsultaSqlSpec, type DocOptions, type DocumentacaoPS, type EncaminhamentoSpec, type FonteDadosSpec, type ItemSpec, type LogicaSpec, type ParametroAcaoSpec, type PopupSpec, type PortalOverviewSpec, type RegraLogicaItem, type StyleConfig } from "./types";
import { detectLang } from "./code-highlight";
import { acaoNome, encaminhamentoNome, groupByDetail, isItemDetailed } from "./doc-options";
import { HIDDEN_GROUP_HINT, HIDDEN_GROUP_SUFFIX, hiddenGroupReason } from "./hidden-group";
import { RB33_SECTION, docSubtitle, etapaIdLine } from "./rb33-format";
import { RB33_SIZE, RB33_DOCX, packRb33Docx, rb33DocxKit, type Rb33DocxKit } from "./rb33-kit/docx";

/** `.docx` of the "Detalhado" documentation and of the portal overview, in the RB-33 look. */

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

/** Every block of the Detalhado model, following the same heading hierarchy as the HTML/Markdown
 *  exports (role-based, not depth-based): h2 etapa / h3 passo / h4 componente / h5 campo / h6 as
 *  the deepest item level, with each item's property groups as sub-labels. Values are bold; code-like
 *  values render in a monospace run/block. */
function detalhado(kit: Rb33DocxKit, opts: DocOptions) {
  const { run } = kit;
  /** Extra bullet level added to every bulleted paragraph — 0 everywhere except while a compact
   *  botão's "Ações" block is rendered nested under its bullet (`compactItemParagraphs`). */
  let lvl = 0;

  const body = (text: string, options: { bullet?: boolean; bold?: boolean; indent?: number } = {}) =>
    new Paragraph({
      spacing: { after: 80 },
      bullet: options.bullet ? { level: (options.indent ?? 0) + lvl } : undefined,
      indent: !options.bullet && options.indent ? { left: options.indent * 360 } : undefined,
      children: [...run(text, { bold: options.bold })],
    });

  /** "Label: **value**" as one bulleted paragraph — the highlighted-value line used everywhere. */
  const kv = (label: string, value: string, indent = 0) => kit.bullet([...run(`${label}: `), ...run(value, { bold: true })], indent + lvl);

  const kvCode = (label: string, value: string, indent = 0) => kit.bullet([...run(`${label}: `), ...run(value, { mono: true, size: RB33_SIZE.table, color: RB33_DOCX.tealDeep })], indent + lvl);

  const titledBullet = (text: string, indent = 0) => body(text, { bullet: true, indent });

  const codeParagraphs = (source: string, lang: Parameters<Rb33DocxKit["code"]>[1], indent = 0) => kit.code(source, lang, (indent + 1) * 360);

  /** Amber " — campos ocultos" run appended to a hidden agrupamento's name. */
  const hiddenBadge = (item: ItemSpec) => (hiddenGroupReason(item) ? [...run(" "), kit.warnTag(`— ${HIDDEN_GROUP_SUFFIX} (${HIDDEN_GROUP_HINT})`)] : []);

  /** A resolved field ref reads "Label (id)" (`formatFieldRef`) — bolds the whole thing,
   *  italicizing just the trailing "(id)" when present, per explicit instruction. Falls back to
   *  bolding the whole string when there's no trailing "(id)" (unresolved fallbacks like "(campo
   *  não identificado)"). */
  function fieldRefRuns(campo: string): TextRun[] {
    const m = campo.match(/^(.+) (\(\d+\))$/);
    if (m) return [...run(`${m[1]} `, { bold: true }), ...run(m[2], { bold: true, italics: true })];
    return [...run(campo, { bold: true })];
  }

  /** One condition, arrow-separated per explicit instruction ("ficha" format): campo → regra →
   *  valor, all three bold — valor omitted for rule ids that don't take one (É desconhecido/É
   *  conhecido). */
  function logicaItemParagraph(l: RegraLogicaItem, indent = 0): Paragraph {
    const children = [...fieldRefRuns(l.campo), ...run(" → "), ...run(l.regra, { bold: true })];
    if (l.valor !== undefined) children.push(...run(" → "), ...run(l.valor, { bold: true }));
    return new Paragraph({ spacing: { after: 80 }, bullet: { level: indent + lvl }, children });
  }

  /** Every mention of "Lógica"/"Condição" renders in the builder's own "ficha" format, per explicit
   *  instruction: a header paragraph "Ação: X → Condição: Y" (the logic's own `action_logic_id`/
   *  `condition_logic_id`), followed by one nested bullet per rule. */
  function logicaSpecParagraphs(spec: LogicaSpec | undefined, indent = 0): Paragraph[] {
    if (!spec || spec.regras.length === 0) return [];
    const header = new Paragraph({
      spacing: { after: 80 },
      bullet: { level: indent + lvl },
      children: [...run("Ação: "), ...run(spec.acao ?? "não identificada", { bold: true }), ...run(" → Condição: "), ...run(spec.condicao ?? "não identificada", { bold: true })],
    });
    return [header, ...spec.regras.map((l) => logicaItemParagraph(l, indent + 1))];
  }

  /** An encaminhamento's "Destino" — a "Campo do sistema"/"Valor fixo" destino (Link externo) only
   *  bolds its own value, not the "Campo do sistema:"/"Valor fixo:" prefix (per explicit
   *  instruction); every other destino kind (etapa/página/pop-up name, etc.) keeps the previous
   *  fully-bold `kv` rendering. */
  function destinoParagraph(destino: string, suffix: string, indent = 0): Paragraph {
    for (const prefixo of ["Campo do sistema: ", "Valor fixo: "]) {
      if (destino.startsWith(prefixo)) {
        return new Paragraph({
          spacing: { after: 80 },
          bullet: { level: indent + lvl },
          children: [...run("Destino: "), ...run(prefixo), ...run(destino.slice(prefixo.length), { bold: true }), ...run(suffix)],
        });
      }
    }
    return kv("Destino", `${destino}${suffix}`, indent);
  }

  /** When unconfigured, renders nothing at all (per explicit instruction — the "Não há sentença SQL
   *  configurada" message is reserved for the etapa/passo's own "Fonte de dados" section, via
   *  `consultaSqlParagraphs`, not for a button ação). */
  function fonteDadosParagraphs(fonte: FonteDadosSpec): Paragraph[] {
    if (!fonte.configurada) return [];
    const temContexto = fonte.contexto.length > 0;
    const out = [
      body("Fonte de dados", { bold: true }),
      kv("Coligada", fonte.codColigada),
      kv("Sistema", fonte.codSistema),
      kv("Consulta", fonte.codConsulta),
      kv("Cache", sim(fonte.usaCache)),
    ];
    if (fonte.usaCache) out.push(kv("Frequência do cache", fonte.frequenciaCache ?? "não informada"));
    out.push(kv("Contexto", sim(temContexto)));
    if (temContexto) {
      out.push(titledBullet("Parâmetros do contexto:", 1));
      for (const c of fonte.contexto) out.push(c.campoVinculado ? kv(c.nome, c.campoVinculado, 2) : titledBullet(c.nome, 2));
    }
    return out;
  }

  /** The real configured SQL query of an etapa/passo (`get-stage-querys`/`step/querys`). */
  function consultaSqlParagraphs(titulo: string, consulta: ConsultaSqlSpec): Paragraph[] {
    if (!consulta.configurada) return [kit.label(titulo), body("Não há sentença SQL configurada")];
    const out = [
      kit.label(titulo),
      kv("Coligada", consulta.codColigada),
      kv("Sistema", consulta.codSistema),
      kv("Consulta", consulta.codConsulta),
      kv("Cache", sim(consulta.usaCache)),
    ];
    if (consulta.usaCache) out.push(kv("Frequência do cache", consulta.frequenciaCache ?? "não informada"));
    out.push(...parametrosParagraphs(consulta.parametros, 0));
    return out;
  }

  /** `label` is "Contexto" for Dataservers/Processos (Salvar dados/Executar processo) — every
   *  other action type calls this the same table "Parâmetros", per explicit instruction. */
  function parametrosParagraphs(parametros: ParametroAcaoSpec[], indent: number, label = "Parâmetros"): Paragraph[] {
    const out = [kv(label, sim(parametros.length > 0), indent)];
    for (const p of parametros) {
      out.push(titledBullet(`${p.nome} - ${p.tipo}`, indent + 1));
      if (p.tipo === "Campo do sistema" && p.campoSistema) out.push(kv("Campo do sistema", p.campoSistema, indent + 2));
      if (p.tipo === "Valor fixo" && p.valorFixo !== undefined) out.push(kv("Valor fixo", p.valorFixo, indent + 2));
    }
    return out;
  }

  function colunasParagraphs(colunas: ColunaDataserverSpec[], indent: number): Paragraph[] {
    if (colunas.length === 0) return [];
    const out = [titledBullet("Colunas:", indent)];
    for (const c of colunas) out.push(kv(`${c.coluna}${c.tabela ? ` (${c.tabela})` : ""}`, c.correspondente, indent + 1));
    return out;
  }

  /** One action per the user's exact target format — the fields shown depend on `tipoAcao`:
   *  Realizar Consulta shows its own código/campos vinculados/parâmetros (and NO Fonte de dados
   *  block, since that's already this); Salvar Dados/Executar processo show the dataserver +
   *  Coluna/Tabela/Correspondente table; Ação Rubeus shows campos configurados + eventos + pessoa
   *  vinculada, no parâmetros table. */
  function acaoParagraphs(acao: AcaoBotaoSpec): Paragraph[] {
    const out = [
      new Paragraph({
        spacing: { after: 80 },
        bullet: { level: lvl },
        children: [
          ...run(`[${acao.ordem}] Tipo da ação: `),
          ...run(acao.tipoAcao, { bold: true }),
          ...(acao.ativada ? [] : [...run(" "), kit.warnTag("[desativada]")]),
        ],
      }),
    ];
    out.push(kv("Descrição", acao.descricao, 1));
    if (acao.mensagemErro) out.push(kv("Mensagem de erro", acao.mensagemErro, 1));

    if (acao.tipoAcao === "Realizar consulta") {
      out.push(kv("Código da consulta", acao.acaoParametrizada ?? "não identificado", 1));
      out.push(kv("Possui campo vinculado", sim(acao.camposConfigurados.length > 0), 2));
      if (acao.camposConfigurados.length > 0) {
        out.push(titledBullet("Campos:", 3));
        acao.camposConfigurados.forEach((c) => out.push(titledBullet(c, 4)));
      }
      out.push(...parametrosParagraphs(acao.parametros, 2));
    } else if (acao.tipoAcao === "Salvar dados" || acao.tipoAcao === "Executar processo") {
      out.push(kv("Dataserver", acao.dataserver ?? "não identificado", 1));
      if (acao.colunas) out.push(...colunasParagraphs(acao.colunas, 1));
      out.push(...parametrosParagraphs(acao.parametros, 1, "Contexto"));
    } else if (acao.tipoAcao === "Ação Rubeus") {
      if (acao.camposConfigurados.length > 0) {
        out.push(titledBullet("Campos configurados:", 1));
        acao.camposConfigurados.forEach((c) => out.push(titledBullet(c, 2)));
      }
      if (acao.eventos && acao.eventos.length > 0) {
        out.push(titledBullet("Eventos:", 1));
        acao.eventos.forEach((e) => out.push(body(`${e.codigo} - ${e.descricao ?? "(evento não identificado)"}`, { bullet: true, indent: 2, bold: true })));
      }
      if (acao.pessoaVinculada) {
        out.push(titledBullet("Pessoa vinculada:", 1));
        out.push(kv("Identificador do contato", acao.pessoaVinculada.identificadorContato ?? "não informado", 2));
        if (acao.pessoaVinculada.tipoContato) out.push(kv("Tipo do contato", acao.pessoaVinculada.tipoContato, 2));
        out.push(kv("Altera contato principal", sim(acao.pessoaVinculada.alterarContatoPrincipal), 2));
      }
    } else {
      if (acao.camposConfigurados.length > 0) {
        out.push(titledBullet("Campos configurados:", 1));
        acao.camposConfigurados.forEach((c) => out.push(titledBullet(c, 2)));
      }
      out.push(...parametrosParagraphs(acao.parametros, 1));
    }

    out.push(...logicaSpecParagraphs(acao.logica, 1));
    if (acao.fonteDados !== undefined) out.push(...fonteDadosParagraphs(acao.fonteDados));
    return out;
  }

  /** A pop-up's own full config (`GET /api/popups/{id}`) — Nome/Permite fechar/Altura e Largura
   *  máxima, its own configured SQL query (`GET /api/popups/querys/{id}`, same shape as a
   *  stage/step's own), then its `content` rendered exactly like a passo's own items (starting
   *  fresh at depth 0, since a pop-up is a self-contained screen), per explicit instruction. */
  function popupParagraphs(popup: PopupSpec): Paragraph[] {
    const out = [
      titledBullet("Pop-up:"),
      kv("Nome", popup.nome, 1),
      kv("Permite fechar", sim(popup.permiteFechar), 1),
      kv("Altura máxima", popup.alturaMaxima ?? "Altura máxima não definida", 1),
      kv("Largura máxima", popup.larguraMaxima ?? "Largura máxima não definida", 1),
    ];
    out.push(...consultaSqlParagraphs("Fonte de dados do pop-up", popup.consultaSql));
    out.push(...itemsParagraphs(popup.itens, 0));
    return out;
  }

  function encaminhamentoParagraphs(enc: EncaminhamentoSpec): Paragraph[] {
    const out = [kv("Tipo", enc.tipo)];
    if (enc.destino !== enc.tipo) out.push(destinoParagraph(enc.destino, enc.novaAba ? " (nova aba)" : ""));
    else if (enc.novaAba) out.push(kv("Nova aba", "Sim"));
    if (enc.parametros && enc.parametros.length > 0) out.push(...parametrosParagraphs(enc.parametros, 0));
    out.push(...logicaSpecParagraphs(enc.logica, 1));
    if (enc.popupDetalhe) out.push(...popupParagraphs(enc.popupDetalhe));
    return out;
  }

  function validacaoParagraphs(detalhes: CampoDetalhado): Paragraph[] {
    const out: Paragraph[] = [];
    for (const v of detalhes.validacoes) {
      const isRegex = v.tipo.toLowerCase().includes("regular");
      out.push(kv(v.tipo, sim(v.ativado)));
      if (v.mensagem) out.push(kv("Mensagem", v.mensagem, 1));
      if (v.valor) out.push(isRegex ? kvCode("Valor", v.valor, 1) : kv("Valor", v.valor, 1));
      if (v.inverter !== undefined) out.push(kv("Inverter", sim(v.inverter), 1));
      if (v.codigo) {
        out.push(titledBullet("Código:", 1));
        out.push(...codeParagraphs(v.codigo, "javascript", 1));
      }
    }
    return out;
  }

  /** A campo's own detail — Identificação/Básico/Multivalorado/Validação/Dados/Propriedades/
   *  Vínculos, each its own h6. */
  function campoDetalhesParagraphs(detalhes: CampoDetalhado): Paragraph[] {
    const id = detalhes.identidade;
    const b = detalhes.basico;
    const dd = detalhes.dados;
    const out: Paragraph[] = [];

    out.push(kit.subLabel("Identificação"));
    out.push(kv("Tipo", id.tipoCampo));
    if (id.tabelaProcessoSeletivo) out.push(kv("Tabela do processo seletivo", id.tabelaProcessoSeletivo));
    out.push(kv("Multivalorado", sim(id.multivalorado)));
    if (id.integracaoRubeus) {
      out.push(kv("Integração Rubeus", sim(id.integracaoRubeus.ativada)));
      if (id.integracaoRubeus.ativada) out.push(kv("Tabela | Coluna", `${id.integracaoRubeus.tabela ?? ""} | ${id.integracaoRubeus.coluna ?? ""}`, 1));
    }
    if (id.integracaoTotvs) {
      out.push(kv("Integração TOTVS", sim(id.integracaoTotvs.ativada)));
      if (id.integracaoTotvs.ativada) {
        out.push(kv("Tabela.Campo", `${id.integracaoTotvs.tabela ?? ""}.${id.integracaoTotvs.campo ?? ""}`, 1));
        if (id.integracaoTotvs.nomeAlternativo) out.push(kv("Nome alternativo", id.integracaoTotvs.nomeAlternativo, 1));
      }
    }

    out.push(kit.subLabel("Básico"));
    const basicoEntries: [string, string | undefined, boolean?][] = [
      ["Rótulo", b.rotulo],
      ["Placeholder", b.placeholder],
      ["Posição do rótulo", b.posicaoRotulo],
      ["Transformar texto", b.transformarTexto],
      ["Descrição", b.descricao],
      ["Dica", b.dica],
      ["Máscara", b.mascara],
      ["Sufixo", b.sufixo],
      ["Prefixo", b.prefixo],
      ["Classe CSS", b.classeCss, true],
    ];
    for (const [label, value, code] of basicoEntries) if (value) out.push(code ? kvCode(label, value) : kv(label, value));
    out.push(kv("Desabilitar", sim(b.desabilitar)));
    out.push(kv("Esconder", sim(b.esconder)));
    out.push(kv("Esconder rótulo", sim(b.esconderRotulo)));

    if (detalhes.multivalorado) {
      out.push(kit.subLabel("Multivalorado"));
      if (detalhes.multivalorado.minOpcoes != null) out.push(kv("Mínimo de opções", String(detalhes.multivalorado.minOpcoes)));
      if (detalhes.multivalorado.maxOpcoes != null) out.push(kv("Máximo de opções", String(detalhes.multivalorado.maxOpcoes)));
    }

    if (detalhes.validacoes.length > 0) {
      out.push(kit.subLabel("Validação"));
      out.push(...validacaoParagraphs(detalhes));
    }

    out.push(kit.subLabel("Dados"));
    if (dd.tipoValorPadrao) out.push(kv(`Valor padrão (${dd.tipoValorPadrao})`, dd.valorPadrao ?? ""));
    if (dd.fonteExterna) {
      out.push(titledBullet("Fonte externa:"));
      out.push(kv("Tipo de envio", dd.fonteExterna.tipoEnvio ?? "não informado", 1));
      out.push(kv("Link", dd.fonteExterna.link ?? "não informado", 1));
      out.push(kv("Salva automaticamente", sim(dd.fonteExterna.salvaAutomaticamente), 1));
      out.push(kv("Envia parâmetros", sim(dd.fonteExterna.enviaParametros), 1));
      if (dd.fonteExterna.parametros.length > 0) {
        out.push(titledBullet("Parâmetros:", 1));
        for (const p of dd.fonteExterna.parametros) out.push(p.campoVinculado ? kv(p.nome, p.campoVinculado, 2) : titledBullet(p.nome, 2));
      }
    }
    if (dd.opcoesPredefinidas?.ativado) {
      out.push(kv("Opções predefinidas", "Ativado"));
      out.push(kv("Fonte", dd.opcoesPredefinidas.fonte ?? "não identificada", 1));
      out.push(kv("Consulta SQL configurada", sim(dd.opcoesPredefinidas.consultaConfigurada), 1));
      if (dd.opcoesPredefinidas.opcoesManuais) {
        out.push(titledBullet("Opções manuais:", 1));
        for (const o of dd.opcoesPredefinidas.opcoesManuais) out.push(kv(o.label, o.value, 2));
      }
    } else {
      out.push(kv("Opções predefinidas", "Desativado"));
    }
    out.push(kv("Somente leitura", sim(dd.somenteLeitura)));

    const propriedadesEntries = Object.entries(detalhes.propriedades);
    if (propriedadesEntries.length > 0) {
      out.push(kit.subLabel("Propriedades"));
      for (const [k, v] of propriedadesEntries) out.push(kv(k, v));
    }
    if (detalhes.vinculos.length > 0) {
      out.push(kit.subLabel("Vínculos"));
      for (const v of detalhes.vinculos) out.push(titledBullet(v));
    }

    return out;
  }

  /** "Não" to "Gerar detalhes das ações do botão": just each ação/encaminhamento's name, with its
   *  own logic nested — the logic is always documented. */
  function acaoNomeParagraphs(acao: AcaoBotaoSpec): Paragraph[] {
    const children = [...run(acaoNome(acao))];
    if (!acao.ativada) children.push(...run(" "), kit.warnTag("[desativada]"));
    return [new Paragraph({ spacing: { after: 80 }, bullet: { level: lvl }, children }), ...logicaSpecParagraphs(acao.logica, 1)];
  }

  function encaminhamentoNomeParagraphs(enc: EncaminhamentoSpec): Paragraph[] {
    return [titledBullet(encaminhamentoNome(enc)), ...logicaSpecParagraphs(enc.logica, 1)];
  }

  /** A botão's "Ações" block — full detail or names only, per `opts.detalhesAcoesBotao`. */
  function botaoAcoesParagraphs(item: ItemSpec): Paragraph[] {
    const detalhe = opts.detalhesAcoesBotao;
    const acao = (a: AcaoBotaoSpec) => (detalhe ? acaoParagraphs(a) : acaoNomeParagraphs(a));
    const out = [kv("Salvar dados", sim(item.salvaDados))];
    if (item.acoesPrimeiroPlano && item.acoesPrimeiroPlano.length > 0) {
      out.push(titledBullet("Primeiro plano (síncrono):"));
      for (const a of item.acoesPrimeiroPlano) out.push(...acao(a));
    }
    if (item.acoesSegundoPlano && item.acoesSegundoPlano.length > 0) {
      out.push(titledBullet("Segundo plano (assíncrono):"));
      for (const a of item.acoesSegundoPlano) out.push(...acao(a));
    }
    out.push(kv("Fechar pop-up", sim(item.fecharPopup)));
    out.push(titledBullet("Encaminhar usuário:"));
    out.push(kv("Redireciona", sim(item.redirecionaUsuario), 1));
    for (const enc of item.encaminhamentos ?? []) out.push(...(detalhe ? encaminhamentoParagraphs(enc) : encaminhamentoNomeParagraphs(enc)));
    return out;
  }

  /** "Não" to the item's "Gerar detalhes" question: one bullet "Categoria: Nome" with its logic
   *  nested (always kept). A compact agrupamento nests its compact children; detailed children are
   *  collected in `after` and rendered as headings right after the list. */
  function compactItemParagraphs(item: ItemSpec, level: number, after: ItemSpec[]): Paragraph[] {
    const out = [new Paragraph({ spacing: { after: 80 }, bullet: { level: level + lvl }, children: [...run(`${CATEGORIA_LABEL[item.categoria]}: `), ...fieldRefRuns(item.nome), ...hiddenBadge(item)] })];
    if (item.logica && item.logica.regras.length > 0) out.push(titledBullet("Lógica:", level + 1), ...logicaSpecParagraphs(item.logica, level + 2));
    if (item.categoria === "agrupamento") {
      for (const child of item.filhos ?? []) {
        if (isItemDetailed(child, opts)) after.push(child);
        else out.push(...compactItemParagraphs(child, level + 1, after));
      }
    }
    if (item.categoria === "botao") {
      out.push(titledBullet("Ações:", level + 1));
      const prev = lvl;
      lvl = level + 2;
      out.push(...botaoAcoesParagraphs(item));
      lvl = prev;
    }
    return out;
  }

  /** Sibling items: detailed ones as headings (`itemParagraphs`), runs of compact ones as bullets
   *  (followed by any detailed descendants, one depth level deeper). */
  function itemsParagraphs(items: ItemSpec[], depth = 0): Paragraph[] {
    const out: Paragraph[] = [];
    for (const group of groupByDetail(items, opts)) {
      if (group.detailed) {
        for (const item of group.items) out.push(...itemParagraphs(item, depth));
        continue;
      }
      const after: ItemSpec[] = [];
      for (const item of group.items) out.push(...compactItemParagraphs(item, 0, after));
      for (const child of after) out.push(...itemParagraphs(child, depth + 1));
    }
    return out;
  }

  /** Renders one item as its own heading — depth-based, per explicit instruction: a top-level item
   *  (direct child of a passo) is h4, an item nested one level inside another component is h5, and
   *  anything deeper is h6 (the deepest level named here — capped there rather than growing past
   *  it) — followed by its own property groups (still fixed h6 headings), then — for an agrupamento
   *  — its children right after, one depth level deeper. */
  function itemParagraphs(item: ItemSpec, depth = 0): Paragraph[] {
    const level = depth <= 0 ? 4 : depth === 1 ? 5 : 6;
    const out: Paragraph[] = [kit.heading(`${CATEGORIA_LABEL[item.categoria]}: ${item.nome}`, level, hiddenBadge(item))];
    const totvs = item.integracaoTotvs && item.categoria !== "campo" ? [item.integracaoTotvs.tabela, item.integracaoTotvs.campo, item.integracaoTotvs.sentenca].filter(Boolean).join(".") : "";

    switch (item.categoria) {
      case "campo":
        if (item.detalhes) out.push(...campoDetalhesParagraphs(item.detalhes));
        break;
      case "texto": {
        out.push(kit.subLabel("Geral"));
        out.push(kv("Conteúdo", item.conteudoHtml ?? ""));
        if (item.classeCss) out.push(kvCode("Classe CSS", item.classeCss));
        out.push(...logicaSpecParagraphs(item.logica));
        break;
      }
      case "agrupamento": {
        out.push(kit.subLabel("Geral"));
        const motivoOculto = hiddenGroupReason(item);
        if (motivoOculto) out.push(kv("Agrupamento de campos ocultos", `Sim (${motivoOculto})`));
        if (item.classeCss) out.push(kvCode("Classe CSS", item.classeCss));
        if (totvs) out.push(kv("TOTVS", totvs));
        if (item.cssCodigo) {
          out.push(titledBullet("CSS:"));
          out.push(...codeParagraphs(item.cssCodigo, "css"));
        }

        if (item.camposAgrupados && item.camposAgrupados.length > 0) {
          out.push(kit.subLabel("Conteúdo"));
          item.camposAgrupados.forEach((campo) => {
            out.push(new Paragraph({ spacing: { after: 80 }, bullet: { level: lvl }, children: fieldRefRuns(campo.nome) }));
            out.push(...logicaSpecParagraphs(campo.logica, 1));
          });
        }

        const personalizacao: Paragraph[] = [];
        if (item.padding) personalizacao.push(kv("Padding", item.padding));
        if (item.larguraMaxima) personalizacao.push(kv("Largura máxima", item.larguraMaxima));
        if (item.background) {
          personalizacao.push(titledBullet("Background:"));
          if (item.background.tipo) personalizacao.push(kv("Tipo", item.background.tipo, 1));
          if (item.background.cor) personalizacao.push(kv("Cor", item.background.cor, 1));
          if (item.background.possuiImagemVinculada) personalizacao.push(kv("Possui imagem vinculada", "Sim", 1));
        }
        if (personalizacao.length > 0) out.push(kit.subLabel("Personalização"), ...personalizacao);

        if (item.alinhamento) {
          out.push(kit.subLabel("Alinhamento"));
          if (item.alinhamento.direcao) out.push(kv("Direção", item.alinhamento.direcao));
          if (item.alinhamento.horizontal) out.push(kv("Alinhamento horizontal", item.alinhamento.horizontal));
          if (item.alinhamento.vertical) out.push(kv("Alinhamento vertical", item.alinhamento.vertical));
        }

        if (item.logica) {
          out.push(kit.subLabel("Lógica"));
          out.push(...logicaSpecParagraphs(item.logica));
        }

        out.push(...itemsParagraphs(item.filhos ?? [], depth + 1));
        break;
      }
      case "botao": {
        out.push(kit.subLabel("Geral"));
        if (item.nomeComponente) out.push(kv("Nome do componente", item.nomeComponente));
        if (item.classeCss) out.push(kvCode("Classe CSS", item.classeCss));

        out.push(kit.subLabel("Personalização"));
        out.push(kv("Título do botão", item.nome));
        out.push(kv("Tema do botão", item.tema ?? "padrão"));
        out.push(kv("Cor", `${item.corBotao ?? "padrão"}${item.usaCorInstitucional ? " (institucional)" : ""}`));
        out.push(kv("Cor do texto", item.corTexto ?? "padrão"));
        out.push(kv("Ícone", sim(item.temIcone)));
        out.push(kv("Escondido", sim(item.escondido)));

        out.push(kit.subLabel("Ações"));
        out.push(...botaoAcoesParagraphs(item));
        break;
      }
      case "cep":
        out.push(kit.subLabel("Geral"));
        if (item.classeCss) out.push(kvCode("Classe CSS", item.classeCss));
        out.push(kit.subLabel("Configuração"));
        out.push(kv("Campo vinculado", item.campoCepVinculado ?? "(não identificado)"));
        out.push(kv("Editável", sim(item.editavel)));
        break;
      case "html":
        out.push(kit.subLabel("Geral"));
        out.push(kv("Tipo", item.tipoHtml === "script" ? "Script" : "HTML"));
        if (item.classeCss) out.push(kvCode("Classe CSS", item.classeCss));
        out.push(kit.subLabel("Conteúdo"));
        out.push(...codeParagraphs(item.conteudoHtml ?? "", detectLang(item.conteudoHtml ?? "", item.tipoHtml)));
        break;
      case "upload": {
        out.push(kit.subLabel("Geral"));
        if (item.classeCss) out.push(kvCode("Classe CSS", item.classeCss));
        out.push(kit.subLabel("Configuração"));
        out.push(kv("Tamanho máximo", `${item.tamanhoMaximoMb ?? "?"}MB`));
        out.push(kv("Múltiplos arquivos", sim(item.multiplosArquivos)));
        for (const alvo of item.camposVinculadosUpload ?? []) out.push(kv(alvo.papel, alvo.campo));
        break;
      }
      default:
        out.push(kit.subLabel("Geral"));
        out.push(kv("Tipo", item.tipo));
        if (item.classeCss) out.push(kvCode("Classe CSS", item.classeCss));
    }

    return out;
  }

  return { kv, body, titledBullet, codeParagraphs, logicaSpecParagraphs, consultaSqlParagraphs, itemsParagraphs, campoDetalhesParagraphs };
}

function documentChildren(doc: DocumentacaoPS, kit: Rb33DocxKit, opts: DocOptions): Paragraph[] {
  const d = detalhado(kit, opts);
  const paragraphs: Paragraph[] = [kit.title(doc.tituloPortal)];
  const subtitle = docSubtitle(doc);
  if (subtitle) paragraphs.push(kit.subtitle(subtitle));

  for (const etapa of doc.etapas) {
    paragraphs.push(kit.h2(`Etapa: ${etapa.nome}`));
    const id = etapaIdLine(etapa);
    if (id) paragraphs.push(kit.mono(id));
    paragraphs.push(kit.label("Lógica de exibição"));
    if (etapa.logicaExibicao.regras.length > 0) paragraphs.push(...d.logicaSpecParagraphs(etapa.logicaExibicao));
    else paragraphs.push(d.body("Nenhuma restrição de exibição identificada."));
    paragraphs.push(kit.label("Descrição"));
    paragraphs.push(kit.body(etapa.descricao));

    paragraphs.push(...d.consultaSqlParagraphs("Fonte de dados da etapa", etapa.consultaSql));

    for (const passo of etapa.passos) {
      paragraphs.push(kit.heading(`Passo: ${passo.nome}`, 3));
      paragraphs.push(...d.consultaSqlParagraphs("Fonte de dados do passo", passo.consultaSql));
      paragraphs.push(...d.itemsParagraphs(passo.itens));
    }

    if (etapa.feedbacks.length > 0) {
      paragraphs.push(kit.label("Feedbacks"));
      etapa.feedbacks.forEach((feedback, index) => {
        const conclusivo = feedback.conclusivo ? " [conclusivo]" : "";
        paragraphs.push(d.kv(`Feedback ${index + 1} (${feedback.nome})${conclusivo}`, feedback.condicao));
      });
    }
    paragraphs.push(kit.label(RB33_SECTION.notas), kit.body(" "));
  }

  if (doc.etapas.length === 0) paragraphs.push(kit.muted("Nenhuma etapa ativa encontrada."));
  return paragraphs;
}

/** One process, or several — each starts on a new page. Runs in the browser via `Packer.toBlob`. */
export async function buildDocx(docs: DocumentacaoPS[], style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): Promise<Blob> {
  const kit = rb33DocxKit(style, opts.estiloCodigo);
  return packRb33Docx(style, docs.map((doc) => documentChildren(doc, kit, opts)));
}

/** `.docx` of the portal-level documentation, one H2 per section. */
export async function buildPortalOverviewDocx(overview: PortalOverviewSpec, style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): Promise<Blob> {
  const kit = rb33DocxKit(style, opts.estiloCodigo);
  const d = detalhado(kit, opts);
  const { kv, titledBullet, codeParagraphs } = d;
  const sim = (v: boolean | undefined) => (v ? "Sim" : "Não");
  const body = (text: string) => kit.body(text);
  const paragraphs: (Paragraph | Table)[] = [kit.title(overview.geral.nome), kit.subtitle(`portal_id ${overview.idPortal}`)];
  let sections = 0;
  const notes = () => paragraphs.push(kit.label(RB33_SECTION.notas), kit.body(" "));
  const section = (titulo: string) => {
    if (sections++ > 0) notes();
    paragraphs.push(kit.h2(titulo));
  };

  const { geral, consultas, scripts, integracoes, seguranca, dominio, totvs } = overview;

  section("Geral");
  paragraphs.push(kv("Título", geral.titulo));
  paragraphs.push(kv("Ativo", sim(geral.ativo)));
  if (geral.paginaEdicaoInscricao) paragraphs.push(kv("Página de edição da inscrição", geral.paginaEdicaoInscricao.nome));
  if (geral.paginaDetalhesUsuario) paragraphs.push(kv("Página de detalhes do usuário", geral.paginaDetalhesUsuario.nome));
  paragraphs.push(kv("Carregamento inteligente", geral.carregamentoInteligente ? "Ativado" : "Desativado"));
  paragraphs.push(kv("VLibras ativo", sim(geral.vlibrasAtivo)));
  paragraphs.push(kv("Cabeçalho ativo", sim(geral.cabecalhoAtivo)));
  if (geral.cabecalhoAtivo && geral.cabecalhoTexto) paragraphs.push(kv("Texto do cabeçalho", geral.cabecalhoTexto));
  if (geral.linkLogoff) paragraphs.push(kv("Link de logoff", geral.linkLogoff));
  paragraphs.push(kv("Título do select de inscrições", geral.tituloSelectInscricoes));
  paragraphs.push(kv("Título da barra de etapas", geral.tituloBarraEtapas));
  paragraphs.push(kv("Título da barra do portal do inscrito", geral.tituloBarraPortalInscrito));

  if (geral.popupLgpd) {
    paragraphs.push(kit.label("Pop-up LGPD"));
    paragraphs.push(kv("Nome", geral.popupLgpd.nome));
    paragraphs.push(kv("Permite fechar", sim(geral.popupLgpd.permiteFechar)));
  }
  if (geral.campoRegistro) {
    paragraphs.push(kit.label("Campo de código do registro"));
    paragraphs.push(kv("Campo", geral.campoRegistro.nome));
  }
  if (geral.campoOfertaCurso) {
    paragraphs.push(kit.label("Campo de oferta de curso"));
    paragraphs.push(...(opts.detalhesCampos ? d.campoDetalhesParagraphs(geral.campoOfertaCurso.detalhes) : [titledBullet(geral.campoOfertaCurso.nome)]));
  }
  if (geral.campoLocalOferta) {
    paragraphs.push(kit.label("Campo de local de oferta"));
    paragraphs.push(...(opts.detalhesCampos ? d.campoDetalhesParagraphs(geral.campoLocalOferta.detalhes) : [titledBullet(geral.campoLocalOferta.nome)]));
  }

  if (geral.camposDetalhesInscricao && geral.camposDetalhesInscricao.length > 0) {
    paragraphs.push(kit.label("Campos dos detalhes da inscrição"));
    paragraphs.push(
      kit.table(
        ["Nome", "Tipo", "Posição", "Alias", "Valor fixo", "Campo do sistema"],
        geral.camposDetalhesInscricao.map((f) => [f.nome, f.tipo, String(f.posicao), f.alias ?? "", f.valorFixo ?? "", f.campoSistema ?? ""].map((v) => [...kit.run(v, { size: RB33_SIZE.table })]))
      )
    );
  }

  section("Consultas TOTVS");
  if (consultas.length === 0) paragraphs.push(body("Nenhuma consulta configurada."));
  for (const c of consultas) {
    paragraphs.push(kit.heading(`${c.codigo} — ${c.descricao}`, 4));
    paragraphs.push(kv("Coligada", c.coligada));
    paragraphs.push(kv("Sistema", c.sistema));
    paragraphs.push(kv("Ativa", sim(c.ativa)));
    paragraphs.push(kv("Cache", sim(c.usaCache)));
    if (c.usaCache) paragraphs.push(kv("Frequência do cache", c.frequenciaCache ?? "não informada"));
    if (c.contexto && c.contexto.length > 0) for (const ctx of c.contexto) paragraphs.push(ctx.campoVinculado ? kv(ctx.nome, ctx.campoVinculado, 1) : titledBullet(ctx.nome, 1));
    // Mesmo formato de `parametrosParagraphs` (usado nas Fontes de dados de etapa/passo e na ação
    // "Realizar consulta" do botão): "Parâmetros: Sim" seguido de um item por parâmetro.
    paragraphs.push(kv("Parâmetros", sim(c.parametros.length > 0)));
    for (const p of c.parametros) {
      paragraphs.push(titledBullet(`${p.nome} - ${p.tipo}`, 1));
      if (p.tipo === "Campo do sistema" && p.campoSistema) paragraphs.push(kv("Campo do sistema", p.campoSistema, 2));
      if (p.tipo === "Valor fixo" && p.valorFixo !== undefined) paragraphs.push(kv("Valor fixo", p.valorFixo, 2));
    }
  }
  section("Scripts");
  if (scripts.gtagCode) paragraphs.push(kv("Tag do Google Analytics", scripts.gtagCode));
  paragraphs.push(kv("Script do Head usa cookies", sim(scripts.scriptHeadComCookies)));
  paragraphs.push(kv("Script do Body usa cookies", sim(scripts.scriptBodyComCookies)));
  if (scripts.scriptHead) {
    paragraphs.push(body("Script (Head):"));
    paragraphs.push(...codeParagraphs(scripts.scriptHead, detectLang(scripts.scriptHead, "html")));
  }
  if (scripts.scriptBody) {
    paragraphs.push(body("Script (Body):"));
    paragraphs.push(...codeParagraphs(scripts.scriptBody, detectLang(scripts.scriptBody, "html")));
  }

  section("Integrações");
  paragraphs.push(body("Consultas vinculadas ao portal a partir do app Integração TOTVS, na ordem configurada."));
  if (integracoes.length === 0) paragraphs.push(body("Nenhuma integração configurada."));
  for (const i of integracoes) {
    paragraphs.push(kit.heading(`[${i.posicao}] ${i.query} — ${i.descricao}`, 4));
    paragraphs.push(kv("Coligada", i.coligada));
    paragraphs.push(kv("Sistema", i.sistema));
    if (i.tbc) paragraphs.push(kv("TBC", i.tbc));
    paragraphs.push(kv("Código externo (Integração TOTVS)", i.codigoExterno));
  }

  section("Segurança");
  if (seguranca.length > 0) for (const s of seguranca) paragraphs.push(kv(s.label, s.tipo));
  else paragraphs.push(body("Nenhum campo de login configurado."));

  section("Domínio");
  if (dominio) {
    paragraphs.push(kv("Tipo", dominio.tipo === "sistema" ? "Domínio fornecido pelo sistema" : "Domínio próprio"));
    paragraphs.push(dominio.tipo === "sistema" ? kv("Domínio do sistema", dominio.dominioSistema) : kv("Domínio próprio", dominio.dominioProprio));
  } else {
    paragraphs.push(body("Domínio não configurado."));
  }

  section("TOTVS");
  paragraphs.push(kv("TBC", totvs.tbc));
  paragraphs.push(kv("Usuário", totvs.usuario));
  paragraphs.push(kv("Coligada", totvs.codColigada));
  paragraphs.push(kv("Filial", totvs.codFilial));
  paragraphs.push(kv("Sistema", totvs.codSistema));
  paragraphs.push(kv("Tipo de curso", totvs.codTipoCurso));

  if (overview.warnings.length > 0) {
    section("Avisos");
    for (const w of overview.warnings) paragraphs.push(titledBullet(w));
  }
  notes();

  return packRb33Docx(style, [paragraphs]);
}
