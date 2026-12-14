// What the Word and PDF exporters share: the table grid and the reading of images.

import type { DocNode } from "./document";

export interface GridCell {
  node: DocNode | null;
}

/** Rows × columns with merged cells opened up: the content stays in the first position, the rest is blank. */
export function tableGrid(table: DocNode): GridCell[][] {
  const grid: GridCell[][] = [];
  (table.content ?? []).forEach((row, r) => {
    grid[r] ??= [];
    let column = 0;
    for (const cell of row.content ?? []) {
      while (grid[r][column]) column++;
      const colspan = Number(cell.attrs?.colspan) || 1;
      const rowspan = Number(cell.attrs?.rowspan) || 1;
      for (let dr = 0; dr < rowspan; dr++) {
        grid[r + dr] ??= [];
        for (let dc = 0; dc < colspan; dc++) grid[r + dr][column + dc] = { node: dr || dc ? null : cell };
      }
      column += colspan;
    }
  });
  const width = Math.max(0, ...grid.map((row) => row.length));
  return grid.map((row) => Array.from({ length: width }, (_, i) => row[i] ?? { node: null }));
}

export const isHeaderRow = (row: GridCell[]) => row.some((c) => c.node?.type === "tableHeader") && row.every((c) => !c.node || c.node.type === "tableHeader");

export function plainText(node: DocNode | null): string {
  if (!node) return "";
  if (node.type === "text") return node.text ?? "";
  if (node.type === "hardBreak") return "\n";
  const separator = node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock" ? "" : "\n";
  return (node.content ?? []).map(plainText).filter(Boolean).join(separator);
}
