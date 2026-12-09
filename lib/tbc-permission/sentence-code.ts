/** Code of the profiles Consulta SQL: RM's CODSENTENCA allows up to 16 characters. */
export const SENTENCE_CODE_MAX = 16

const CODE_FORMAT = /^[A-Za-z0-9._-]+$/

export function sentenceCodeProblem(code: string): string | null {
  if (!code.trim()) return "Informe o código da consulta"
  if (code.length > SENTENCE_CODE_MAX) return `O código aceita no máximo ${SENTENCE_CODE_MAX} caracteres`
  if (!CODE_FORMAT.test(code)) return "Use apenas letras, números, ponto, hífen e sublinhado"
  return null
}

/** Numbered consultas the client already has: RB.PS.IM.NNN (999 is the tests sentence, .RSP the portal group). */
const NUMBERED = /^RB\.PS\.IM\.(\d+)$/i
const TESTS_NUMBER = 999

/**
 * Next code in the RB.PS.IM.NNN sequence after the highest one among `existing` (059 → RB.PS.IM.060),
 * or null when there is no numbered consulta to follow — the caller then asks for the code by hand.
 */
export function suggestNextSentenceCode(existing: string[]): string | null {
  let max = -1
  let width = 3
  for (const code of existing) {
    const m = NUMBERED.exec(code.trim())
    if (!m) continue
    const n = Number(m[1])
    if (n === TESTS_NUMBER) continue
    if (n > max) {
      max = n
      width = Math.max(3, m[1].length)
    }
  }
  if (max < 0) return null
  const next = `RB.PS.IM.${String(max + 1).padStart(width, "0")}`
  return next.length <= SENTENCE_CODE_MAX ? next : null
}
