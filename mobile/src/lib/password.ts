/** Password rules — same as the web (lib/validators.ts passwordRequirements). */

export const PASSWORD_RULES: { label: string; test: (value: string) => boolean }[] = [
  { label: "De 8 a 32 caracteres", test: (v) => v.length >= 8 && v.length <= 32 },
  { label: "Uma letra maiúscula", test: (v) => /[A-Z]/.test(v) },
  { label: "Uma letra minúscula", test: (v) => /[a-z]/.test(v) },
  { label: "Um número", test: (v) => /\d/.test(v) },
  { label: "Um caractere especial", test: (v) => /[^A-Za-z0-9]/.test(v) },
]

export function passwordIsValid(value: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(value))
}
