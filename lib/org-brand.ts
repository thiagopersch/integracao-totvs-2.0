import { parseBranding, type Branding } from "@/lib/branding"

/** Identity of one organization, kept in `organizations.configs.brand`. Null = not set up. */
export function organizationBrand(configs: unknown): Branding | null {
  const brand = (configs as { brand?: unknown } | null)?.brand
  return brand && typeof brand === "object" ? parseBranding(JSON.stringify(brand)) : null
}

/** Accent color of a session: the user's pick in this organization, else the organization's. */
export function sessionColor(userColor: string | null | undefined, configs: unknown): string | null {
  const color = userColor ?? organizationBrand(configs)?.color
  return color && color !== "default" ? color : null
}
