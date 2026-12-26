/**
 * The only account that can be the general administrator, in every environment. No screen may give
 * this address to another account: whoever holds it holds that access.
 */
export const PLATFORM_ADMIN_EMAIL = "thiagopersch@gmail.com"

export const isPlatformAdminEmail = (email: string) => email.trim().toLowerCase() === PLATFORM_ADMIN_EMAIL
