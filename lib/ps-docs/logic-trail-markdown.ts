import { stripBold } from "./rb33-kit/bold";
import { buildTrilhaRow } from "./logic-trail-format";
import type { LogicTrailDoc } from "./types";

/** Markdown of the "Trilhas de lógica" documentation, with the RB-33 hierarchy (title, mono
 *  subtitle, one `##` per trail, bold labels) — Início (breadcrumb) → Meio (regras+condição, ou a
 *  fonte de dados) → Fim (elemento afetado/alimentado), in the order of the builder. */
export function logicTrailToMarkdown(doc: LogicTrailDoc): string {
  const lines: string[] = [`# Trilhas de lógica — ${doc.tituloPortal}`, ""];
  if (doc.idPs) lines.push(`\`selective_process_id ${doc.idPs}\``, "");

  if (doc.trilhas.length === 0) {
    lines.push("Nenhuma lógica de exibição/ação ou origem de dados identificada.", "");
    return lines.join("\n");
  }

  for (const entry of doc.trilhas) {
    const row = buildTrilhaRow(entry);
    lines.push(`## ${row.tipoLabel}`, "", "**Início**", "", row.breadcrumb, "", "**Meio**", "");
    if (row.acao !== undefined) {
      lines.push(`- Ação: **${stripBold(row.acao)}**`, `- Condição: **${stripBold(row.condicao ?? "não identificada")}**`);
      for (const r of row.regras ?? []) {
        lines.push(`  - ${r.campo} → **${stripBold(r.regra)}**${r.valor !== undefined ? ` → **${stripBold(r.valor)}**` : ""}`);
      }
    } else {
      for (const l of row.meioLines) lines.push(`- ${l.label}: **${stripBold(l.value)}**`);
      if (row.parametros && row.parametros.length > 0) {
        lines.push("- Parâmetros:");
        for (const p of row.parametros) lines.push(p.detalhe ? `  - ${p.nome}: **${stripBold(p.detalhe)}**` : `  - ${p.nome}`);
      }
    }
    lines.push("", "**Fim**", "", `**${stripBold(row.elemento)}**`, "", "---", "");
  }

  return lines.join("\n").trim() + "\n";
}
