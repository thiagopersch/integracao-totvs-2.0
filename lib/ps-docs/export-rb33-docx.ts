import { BorderStyle, Paragraph, ShadingType, Table, TextRun } from "docx";
import { RB33_SECTION, buildRb33Doc, isGrupoOculto, type Rb33Doc, type Rb33Etapa, type Rb33Item } from "./rb33-format";
import { RB33_SIZE, RB33_DOCX, packRb33Docx, rb33DocxKit, type Rb33DocxKit } from "./rb33-kit/docx";
import { DEFAULT_DOC_OPTIONS, type DocOptions, type DocumentacaoPS, type StyleConfig } from "./types";

/** .docx for the "Resumido (RB-33)" model — same structure as the RB-33 HTML: numbered section
 *  labels, one bullet per field with its notes as indented lines, one table per button. */

const { tealDeep: TEAL_DEEP, tealSoft: TEAL_SOFT, muted: MUTED, required: REQUIRED, amberBg: AMBER_BG, amberTag: AMBER_TAG, amberText: AMBER_TEXT, amberBorder: AMBER_BORDER } = RB33_DOCX;

function docChildren(d: Rb33Doc, kit: Rb33DocxKit): (Paragraph | Table)[] {
  const { run, lines, label, body, muted, mono } = kit;
  const widths = [20, 48, 32];

  const out: (Paragraph | Table)[] = [kit.title(d.titulo)];
  if (d.subtitulo) out.push(kit.subtitle(d.subtitulo));

  const etapa = (e: Rb33Etapa) => {
    out.push(kit.h2(`Etapa: ${e.nome}`));
    if (e.idLinha) out.push(mono(e.idLinha));
    if (e.fonteDados) out.push(mono(`Fonte de dados da etapa: ${e.fonteDados}`));

    out.push(label(RB33_SECTION.logica));
    out.push(body(e.logica.join("\n")));
    out.push(label(RB33_SECTION.descricao));
    out.push(body(e.descricao));

    out.push(label(RB33_SECTION.passos));
    for (const p of e.passos) {
      out.push(kit.heading(`Passo: ${p.nome}`, 3));
      if (p.fonteDados) out.push(mono(`Fonte de dados do passo: ${p.fonteDados}`));
      if (p.itens.length === 0) out.push(muted("Nenhum campo neste passo."));
      const itemParas = (item: Rb33Item, level: number) => {
        const hidden = !!item.tag && /^Oculto/.test(item.tag);
        const children: TextRun[] = [];
        if (item.tag) children.push(...run(` ${item.tag.toUpperCase()} `, { bold: true, size: RB33_SIZE.tag, color: hidden ? AMBER_TEXT : TEAL_DEEP, shade: hidden ? AMBER_TAG : TEAL_SOFT }), ...run(" "));
        children.push(...run(item.nome));
        if (item.obrigatorio) children.push(...run(" *", { bold: true, color: REQUIRED }));
        if (item.cond) children.push(...run(` — ${item.cond}`, { italics: true, color: MUTED }));
        out.push(new Paragraph({ bullet: { level }, spacing: { after: item.notas.length ? 20 : 80 }, children }));
        const indent = 720 + level * 360;
        for (const n of item.notas) {
          out.push(new Paragraph({ indent: { left: indent }, spacing: { after: 20 }, children: [...run(n.texto, { size: RB33_SIZE.table, color: MUTED })] }));
          if (n.codigo) out.push(...kit.code(n.codigo, "javascript", indent));
        }
      };
      for (const e of p.itens) {
        if (!isGrupoOculto(e)) {
          itemParas(e, 0);
          continue;
        }
        const amber = { type: ShadingType.CLEAR, fill: AMBER_BG, color: "auto" } as const;
        const bar = { left: { style: BorderStyle.SINGLE, size: 24, color: AMBER_BORDER, space: 6 } };
        out.push(new Paragraph({ spacing: { before: 120, after: 0 }, shading: amber, border: bar, children: [...run(e.titulo, { bold: true, color: AMBER_TEXT })] }));
        out.push(new Paragraph({ spacing: { after: 60 }, shading: amber, border: bar, children: [...run(`Identificado por: ${e.motivo}${e.cond ? ` · agrupamento ${e.cond}` : ""}`, { size: RB33_SIZE.meta, color: AMBER_TEXT })] }));
        if (e.itens.length === 0) out.push(muted("Agrupamento sem campos."));
        for (const i of e.itens) itemParas(i, 1);
      }
    }

    out.push(label(RB33_SECTION.feedbacks));
    if (e.feedbacks.length === 0) out.push(muted("Nenhum feedback configurado."));
    for (const f of e.feedbacks) out.push(new Paragraph({ spacing: { after: 80 }, children: [...run(f.rotulo, { bold: true }), ...lines(f.texto)] }));

    out.push(label(RB33_SECTION.acoes));
    if (e.botoes.length === 0) out.push(muted(RB33_SECTION.semAcoes));
    for (const b of e.botoes) {
      out.push(new Paragraph({ spacing: { before: 160, after: 60 }, children: [...run(b.titulo, { bold: true }), ...(b.cond ? [...run(` — botão ${b.cond}`, { italics: true, size: RB33_SIZE.table, color: MUTED })] : [])] }));
      out.push(
        kit.table(
          RB33_SECTION.colunas,
          b.linhas.map((l) => [
            [...run(l.tipo, { size: RB33_SIZE.table })],
            [
              ...(l.titulo ? [...run(l.titulo, { bold: true, size: RB33_SIZE.table })] : []),
              ...(l.descricao ? [...run(`${l.titulo ? " " : ""}${l.descricao}`, { size: RB33_SIZE.table })] : []),
              ...(l.queryCode ? [...run(` (${l.queryCode})`, { mono: true, size: RB33_SIZE.code, color: TEAL_DEEP })] : []),
            ],
            l.logica ? lines(l.logica, { size: RB33_SIZE.table }) : [...run("—", { size: RB33_SIZE.table, color: MUTED })],
          ]),
          widths
        )
      );
    }
    out.push(label(RB33_SECTION.notas));
    out.push(new Paragraph({ spacing: { after: 120 }, children: [...run(" ")] }));
  };

  if (d.etapas.length === 0) out.push(muted("Nenhuma etapa ativa encontrada."));
  d.etapas.forEach(etapa);
  return out;
}

/** One process, or several (portal) — each process starts on a new page. */
export async function buildRb33Docx(docs: DocumentacaoPS[], style: StyleConfig, opts: DocOptions = DEFAULT_DOC_OPTIONS): Promise<Blob> {
  const kit = rb33DocxKit(style, opts.estiloCodigo);
  return packRb33Docx(style, docs.map((d) => docChildren(buildRb33Doc(d, opts), kit)));
}
