import type { RpcEntry, RpcModule } from "./define"
import { account } from "./modules/account"
import { checklist } from "./modules/checklist"
import { catalog } from "./modules/catalog"
import { rubeus } from "./modules/rubeus"
import { integrations } from "./modules/integrations"
import { admin } from "./modules/admin"
import { assistant } from "./modules/assistant"
import { agenda } from "./modules/agenda"
import { clients } from "./modules/clients"
import { dashboard } from "./modules/dashboard"
import { mapeador } from "./modules/mapeador"
import { operations } from "./modules/operations"
import { projects } from "./modules/projects"
import { registryCrud } from "./modules/registry-crud"
import { totvsRm } from "./modules/totvs-rm"
import { permissions } from "./modules/permissions"
import { reports } from "./modules/reports"
import { soap } from "./modules/soap"
import { totvsApis } from "./modules/totvs-apis"

/**
 * Every procedure the mobile app may call through /api/mobile/v1/rpc/[name]. Anything not listed
 * here answers 404 — the allow-list is the whole public surface of the RPC route.
 */
const MODULES: RpcModule[] = [registryCrud, clients, operations, agenda, dashboard, account, assistant, projects, mapeador, totvsRm, checklist, permissions, reports, soap, totvsApis, catalog, rubeus, integrations, admin]

function merge(modules: RpcModule[]): Map<string, RpcEntry> {
  const map = new Map<string, RpcEntry>()
  for (const mod of modules) {
    for (const [name, entry] of Object.entries(mod)) {
      if (map.has(name)) throw new Error(`Procedimento RPC duplicado: ${name}`)
      map.set(name, entry)
    }
  }
  return map
}

export const rpcRegistry = merge(MODULES)
