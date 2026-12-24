import { isThemeColorKey, type ThemeColorKey } from "@/constants/theme-colors"

/** Look of the login screen, edited by the admin. Stored as one JSON row of `app_config`. */
export interface Branding {
  name: string
  logoUrl: string | null
  color: ThemeColorKey
}

export const BRANDING_KEY = "login_branding"
export const DEFAULT_BRANDING: Branding = { name: "Integração TOTVS RM", logoUrl: null, color: "default" }

/** Anything missing or malformed falls back to the default: the login screen must always render. */
export function parseBranding(value: string | null | undefined): Branding {
  try {
    const raw = JSON.parse(value ?? "{}") as Partial<Branding>
    const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : ""
    const logo = typeof raw.logoUrl === "string" && /^(\/|https:\/\/)/.test(raw.logoUrl) ? raw.logoUrl : null
    return { name: name || DEFAULT_BRANDING.name, logoUrl: logo, color: isThemeColorKey(raw.color) ? raw.color : "default" }
  } catch {
    return DEFAULT_BRANDING
  }
}
