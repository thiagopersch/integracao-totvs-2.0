import { getCachedEntitySignature } from "@/queries/registries"
import { RegistrySync } from "@/components/shared/registry-sync"
import type { RegistryKey } from "@/lib/registry-fingerprint"

/**
 * One line per CRUD page: `<RegistrySyncBoundary organizationId={…} keys={["tags"]} />`. Renders nothing; in
 * the background the browser checks that the registries the page lists are current (see RegistrySync).
 */
export async function RegistrySyncBoundary({ organizationId, keys }: { organizationId: string; keys: RegistryKey[] }) {
  const entries = await Promise.all(keys.map(async (key) => [key, await getCachedEntitySignature(organizationId, key)] as const))
  return <RegistrySync signature={Object.fromEntries(entries)} />
}
