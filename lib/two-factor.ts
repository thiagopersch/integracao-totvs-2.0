/** What the second login step asks for. Client-safe: the login screens read the same codes. */

export type TwoFactorMethod = "totp" | "email"
export type TwoFactorProblem = "required" | "invalid" | "blocked" | "delivery"

export const TWO_FACTOR_MESSAGES: Record<TwoFactorProblem, string> = {
  required: "Informe o código de verificação.",
  invalid: "Código inválido ou expirado.",
  blocked: "Muitos códigos errados. Aguarde alguns minutos e tente de novo.",
  delivery: "Não foi possível enviar o código por e-mail. Avise o administrador.",
}

export const twoFactorErrorCode = (method: TwoFactorMethod, problem: TwoFactorProblem) => `two_factor:${method}:${problem}`

export function parseTwoFactorErrorCode(code: string): { method: TwoFactorMethod; problem: TwoFactorProblem } | null {
  const [prefix, method, problem] = code.split(":")
  if (prefix !== "two_factor" || (method !== "totp" && method !== "email") || !(problem in TWO_FACTOR_MESSAGES)) return null
  return { method, problem: problem as TwoFactorProblem }
}
