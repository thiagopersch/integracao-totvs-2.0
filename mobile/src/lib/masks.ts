/** Input masks shared with the web (lib/masks.ts). */

const onlyDigits = (value: string | null | undefined) => (value ?? "").replace(/\D/g, "")

/** (11) 98765-4321 / (11) 3234-5678 while typing. */
export function formatPhone(value: string | null | undefined): string {
  const digits = onlyDigits(value).slice(0, 11)
  if (digits.length === 0) return ""
  if (digits.length <= 2) return digits.replace(/^(\d*)/, "($1")
  if (digits.length <= 6) return digits.replace(/^(\d{2})(\d*)/, "($1) $2")
  if (digits.length <= 10) return digits.replace(/^(\d{2})(\d{4})(\d*)/, "($1) $2-$3")
  return digits.replace(/^(\d{2})(\d{5})(\d*)/, "($1) $2-$3")
}

/** 000.000.000-00 (CPF) or 00.000.000/0000-00 (CNPJ) while typing. */
export function formatDocument(value: string | null | undefined): string {
  const d = onlyDigits(value).slice(0, 14)
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1-$2")
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2")
}
