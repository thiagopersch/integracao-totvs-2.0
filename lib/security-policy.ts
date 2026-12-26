// Fields of the admin-editable security policy (/admin/settings?tab=security). Client-safe: the
// form and the server read the same defaults and limits from here.

/** `default` = what the application did before the field became editable. `min`/`max` keep an admin
 *  from saving something that would lock everyone out or remove a protection altogether. */
export const SECURITY_NUMBER_FIELDS = {
  bcryptSaltRounds: { default: 12, min: 10, max: 14 },
  loginPerAccountMaxAttempts: { default: 8, min: 3, max: 50 },
  loginPerAccountWindowMinutes: { default: 15, min: 5, max: 60 },
  loginPerIpMaxAttempts: { default: 10, min: 3, max: 100 },
  loginPerIpWindowMinutes: { default: 15, min: 5, max: 60 },
  // Never below 8: the password form's own schema (lib/validators.ts) already requires it there.
  passwordMinLength: { default: 8, min: 8, max: 32 },
  passwordHistoryCount: { default: 0, min: 0, max: 24 },
  passwordExpiryDays: { default: 0, min: 0, max: 365 },
  resetTokenTtlMinutes: { default: 5, min: 1, max: 60 },
  resetCooldownSeconds: { default: 60, min: 0, max: 3600 },
  resetMaxPerEmailPerHour: { default: 3, min: 1, max: 20 },
  resetMaxPerIpPerHour: { default: 10, min: 1, max: 100 },
  changePasswordMaxAttempts: { default: 5, min: 3, max: 50 },
  changePasswordWindowMinutes: { default: 15, min: 5, max: 60 },
  sessionIdleHours: { default: 168, min: 1, max: 720 },
  mobileTokenDays: { default: 30, min: 1, max: 90 },
  rateLimitAnonymousPerMinute: { default: 100, min: 30, max: 2000 },
  rateLimitUserPerMinute: { default: 300, min: 100, max: 5000 },
  rateLimitRouteDataPerMinute: { default: 600, min: 200, max: 10000 },
  rateLimitSharePerMinute: { default: 240, min: 60, max: 2000 },
  sharePinLockMinutes: { default: 15, min: 1, max: 1440 },
  // 0 = off. `floor`: the smallest value accepted when on, so a typo can't wipe recent history.
  inactivateUsersAfterDays: { default: 0, min: 0, max: 730, floor: 30 },
  soapLogRetentionDays: { default: 0, min: 0, max: 3650, floor: 30 },
  auditLogRetentionDays: { default: 0, min: 0, max: 3650, floor: 90 },
  emailLogRetentionDays: { default: 0, min: 0, max: 3650, floor: 30 },
  apiLogRetentionDays: { default: 0, min: 0, max: 3650, floor: 30 },
  notificationRetentionDays: { default: 0, min: 0, max: 3650, floor: 30 },
  contractExpiryAlertDays: { default: 0, min: 0, max: 365 },
  tbcMonitorMinutes: { default: 0, min: 0, max: 1440, floor: 15 },
  twoFactorEmailCodeMinutes: { default: 10, min: 1, max: 30 },
} as const

export const SECURITY_BOOLEAN_FIELDS = {
  forgotPasswordEnabled: true,
  resetNotifyOnChange: true,
  resetDisconnectGoogle: false,
  soapWriteRequiresPermission: false,
  soapConfirmWrites: true,
  twoFactorEnabled: false,
  twoFactorRequiredAdmins: false,
  twoFactorRequiredAll: false,
  expenseApprovalEnabled: false,
  cnpjLookupEnabled: false,
} as const

/** Free text of the two password e-mails; empty = the default below. */
export const SECURITY_TEXT_FIELDS = {
  resetEmailSubject: { max: 150, default: "Redefinição de senha" },
  resetEmailBody: {
    max: 3000,
    default:
      "Olá, {{nome}}.\n\nRecebemos um pedido para redefinir a sua senha. Abra o link abaixo em até {{minutos}} minuto(s):\n\n{{link}}\n\nO link só pode ser usado uma vez. Se você não fez este pedido, ignore este e-mail: a sua senha continua a mesma.",
  },
  changedEmailSubject: { max: 150, default: "Sua senha foi alterada" },
  changedEmailBody: {
    max: 3000,
    default:
      "Olá, {{nome}}.\n\nA senha da sua conta foi alterada em {{data}}. Se não foi você, avise o administrador do sistema imediatamente.",
  },
} as const

/** Message template (id) used instead of the text above; empty = the text. */
export const SECURITY_TEMPLATE_FIELDS = {
  resetTemplateId: "PASSWORD_RESET",
  changedTemplateId: "PASSWORD_CHANGED",
} as const

export type SecurityTemplateKey = keyof typeof SECURITY_TEMPLATE_FIELDS
export type SecurityNumberKey = keyof typeof SECURITY_NUMBER_FIELDS
export type SecurityBooleanKey = keyof typeof SECURITY_BOOLEAN_FIELDS
export type SecurityTextKey = keyof typeof SECURITY_TEXT_FIELDS

export type SecurityPolicy = Record<SecurityNumberKey, number> &
  Record<SecurityBooleanKey, boolean> &
  Record<SecurityTextKey, string> &
  Record<SecurityTemplateKey, string>

const entries = <T extends object>(value: T) => Object.entries(value) as [keyof T, T[keyof T]][]

export const SECURITY_POLICY_DEFAULTS = Object.fromEntries([
  ...entries(SECURITY_NUMBER_FIELDS).map(([key, spec]) => [key, spec.default]),
  ...entries(SECURITY_BOOLEAN_FIELDS),
  ...entries(SECURITY_TEXT_FIELDS).map(([key, spec]) => [key, spec.default]),
  ...entries(SECURITY_TEMPLATE_FIELDS).map(([key]) => [key, ""]),
]) as SecurityPolicy

/** Effective policy from a stored row (or from form input over `base`): every value in range. */
export function resolveSecurityPolicy(
  row: Partial<Record<keyof SecurityPolicy, unknown>> | null | undefined,
  base: SecurityPolicy = SECURITY_POLICY_DEFAULTS
): SecurityPolicy {
  const policy = { ...base }
  if (!row) return policy
  for (const [key, spec] of entries(SECURITY_NUMBER_FIELDS)) {
    const value = row[key]
    if (typeof value === "number" && Number.isFinite(value)) {
      const clamped = Math.min(Math.max(Math.round(value), spec.min), spec.max)
      policy[key] = "floor" in spec && clamped > 0 ? Math.max(clamped, spec.floor) : clamped
    }
  }
  for (const [key] of entries(SECURITY_BOOLEAN_FIELDS)) {
    const value = row[key]
    if (typeof value === "boolean") policy[key] = value
  }
  for (const [key, spec] of entries(SECURITY_TEXT_FIELDS)) {
    const value = row[key]
    if (value === undefined) continue
    const text = typeof value === "string" ? value.trim().slice(0, spec.max) : ""
    policy[key] = text || spec.default
  }
  for (const [key] of entries(SECURITY_TEMPLATE_FIELDS)) {
    const value = row[key]
    if (value !== undefined) policy[key] = typeof value === "string" ? value : ""
  }
  return policy
}
