import type { Paragraph } from "docx";
import { buildTrilhaRow } from "./logic-trail-format";
import { RB33_SECTION } from "./rb33-format";
import { packRb33Docx, rb33DocxKit } from "./rb33-kit/docx";
import { DEFAULT_STYLE, type LogicTrailDoc, type StyleConfig } from "./types";

/** `.docx` of the "Trilhas de lógica" documentation, in the RB-33 look (`rb33-kit`): one H2 per
 *  trail with Início → Meio → Fim labels. Runs in the browser; callers import this module only when
 *  the user actually exports, so `docx` is downloaded on demand. */
export async function buildLogicTrailDocx(doc: LogicTrailDoc, style: StyleConfig = DEFAULT_STYLE): Promise<Blob> {
  const kit = rb33DocxKit(style);
  const { run } = kit;
  const kv = (label: string, value: string, level = 0) => kit.bullet([...run(`${label}: `), ...run(value, { bold: true })], level);

  const out: Paragraph[] = [kit.title(`Trilhas de lógica — ${doc.tituloPortal}`)];
  if (doc.idPs) out.push(kit.subtitle(`selective_process_id ${doc.idPs}`));
  if (doc.trilhas.length === 0) out.push(kit.muted("Nenhuma lógica de exibição/ação ou origem de dados identificada."));

  for (const entry of doc.trilhas) {
    const row = buildTrilhaRow(entry);
    out.push(kit.h2(row.tipoLabel), kit.label("Início"), kit.body(row.breadcrumb), kit.label("Meio"));
    if (row.acao !== undefined) {
      out.push(kv("Ação", row.acao), kv("Condição", row.condicao ?? "não identificada"));
      for (const r of row.regras ?? []) {
        const children = [...run(`${r.campo} → `), ...run(r.regra, { bold: true })];
        if (r.valor !== undefined) children.push(...run(" → "), ...run(r.valor, { bold: true }));
        out.push(kit.bullet(children, 1));
      }
    } else {
      for (const l of row.meioLines) out.push(kv(l.label, l.value));
      for (const p of row.parametros ?? []) out.push(p.detalhe ? kv(p.nome, p.detalhe, 1) : kit.bullet([...run(p.nome)], 1));
    }
    out.push(kit.label("Fim"), kit.body(row.elemento), kit.label(RB33_SECTION.notas), kit.body(" "));
  }

  return packRb33Docx(style, [out]);
}
