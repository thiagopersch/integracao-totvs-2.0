import { shareText } from "@/lib/files"

/** ";"-separated CSV with BOM (opens with accents intact in Excel pt-BR), through the share sheet. */
export function shareCsv(header: string[], rows: string[][], name: string) {
  const quote = (v: string) => `"${v.replace(/"/g, '""')}"`
  const lines = [header, ...rows].map((r) => r.map(quote).join(";"))
  return shareText("﻿" + lines.join("\n"), `${name}.csv`)
}
