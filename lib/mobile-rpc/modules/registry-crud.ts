import { createTag, updateTag, deleteTag, bulkDeleteTags, listAllTags } from "@/actions/tags"
import {
  createDepartment,
  updateDepartment,
  deleteDepartment,
  bulkDeleteDepartments,
  listAllDepartments,
} from "@/actions/departments"
import {
  createRequester,
  updateRequester,
  deleteRequester,
  setRequesterStatus,
  bulkDeleteRequesters,
  listAllRequesters,
} from "@/actions/requesters"
import {
  createDemandType,
  updateDemandType,
  deleteDemandType,
  bulkDeleteDemandTypes,
  listAllDemandTypes,
} from "@/actions/demand-types"
import {
  createAnalyst,
  updateAnalyst,
  deleteAnalyst,
  setAnalystStatus,
  bulkDeleteAnalysts,
  listAllAnalysts,
} from "@/actions/analysts"
import { listAllClients } from "@/actions/admin/clients"
import {
  createBranch,
  updateBranch,
  deleteBranch,
  setBranchStatus,
  bulkDeleteBranches,
  listAllBranches,
} from "@/actions/branches"
import { listBranches } from "@/queries/branches"
import { listTags } from "@/queries/tags"
import { registryScopeOf } from "@/lib/registry-scope"
import { listDepartments } from "@/queries/departments"
import { listRequesters } from "@/queries/requesters"
import { listDemandTypes } from "@/queries/demand-types"
import { listAnalysts } from "@/queries/analysts"
import { listParams, rpc, str, strList, type RpcModule } from "../define"

/** Cadastros › Equipe e Classificação — same reads as app/(dashboard)/registry/<x>/page.tsx. */
/** Branches as picker options of the setor / solicitante forms, labelled with their client. */
async function branchOptions() {
  const [branches, clients] = await Promise.all([listAllBranches(), listAllClients()])
  const names = new Map(clients.map((c) => [c.id, c.name]))
  return branches
    .filter((b) => names.has(b.clientId))
    .map((b) => ({ id: b.id, clientId: b.clientId, name: `${names.get(b.clientId)} — ${b.name}`, color: b.color, status: b.status }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
}

export const registryCrud: RpcModule = {
  "branches.list": rpc(["branches", "read"], (ctx, params: unknown, clientIds: unknown) =>
    listBranches(listParams(params), ctx.organizationId, registryScopeOf(ctx), strList(clientIds))
  ),
  "branches.clientOptions": rpc(["branches", "read"], () => listAllClients()),
  "branches.create": rpc(["branches", "create"], (_ctx, form: FormData) => createBranch(form), { form: [0] }),
  "branches.update": rpc(["branches", "update"], (_ctx, id: unknown, form: FormData) => updateBranch(str(id), form), {
    form: [1],
  }),
  "branches.setStatus": rpc(["branches", "update"], (_ctx, id: unknown, status: unknown) =>
    setBranchStatus(str(id), status === true)
  ),
  "branches.delete": rpc(["branches", "delete"], (_ctx, id: unknown) => deleteBranch(str(id))),
  "branches.bulkDelete": rpc(["branches", "delete"], (_ctx, ids: unknown) => bulkDeleteBranches(strList(ids))),

  "tags.list": rpc(["tags", "read"], (ctx, params: unknown) => listTags(listParams(params), ctx.organizationId)),
  "tags.all": rpc(["tags", "read"], () => listAllTags()),
  "tags.create": rpc(["tags", "create"], (_ctx, form: FormData) => createTag(form), { form: [0] }),
  "tags.update": rpc(["tags", "update"], (_ctx, id: unknown, form: FormData) => updateTag(str(id), form), {
    form: [1],
  }),
  "tags.delete": rpc(["tags", "delete"], (_ctx, id: unknown) => deleteTag(str(id))),
  "tags.bulkDelete": rpc(["tags", "delete"], (_ctx, ids: unknown) => bulkDeleteTags(strList(ids))),

  "departments.list": rpc(["departments", "read"], (ctx, params: unknown, clientIds: unknown, branchIds: unknown) =>
    listDepartments(listParams(params), ctx.organizationId, registryScopeOf(ctx), strList(clientIds), strList(branchIds))
  ),
  "departments.branchOptions": rpc(["departments", "read"], () => branchOptions()),
  "departments.all": rpc(["departments", "read"], () => listAllDepartments()),
  // Options of the department form (same lists the web page loads with it).
  "departments.clientOptions": rpc(["departments", "read"], () => listAllClients()),
  "departments.requesterOptions": rpc(["departments", "read"], () => listAllRequesters()),
  "departments.create": rpc(["departments", "create"], (_ctx, form: FormData) => createDepartment(form), {
    form: [0],
  }),
  "departments.update": rpc(
    ["departments", "update"],
    (_ctx, id: unknown, form: FormData) => updateDepartment(str(id), form),
    { form: [1] }
  ),
  "departments.delete": rpc(["departments", "delete"], (_ctx, id: unknown) => deleteDepartment(str(id))),
  "departments.bulkDelete": rpc(["departments", "delete"], (_ctx, ids: unknown) => bulkDeleteDepartments(strList(ids))),

  "requesters.list": rpc(["requesters", "read"], (ctx, params: unknown, branchIds: unknown) =>
    listRequesters(listParams(params), ctx.organizationId, registryScopeOf(ctx), strList(branchIds))
  ),
  "requesters.branchOptions": rpc(["requesters", "read"], () => branchOptions()),
  "requesters.all": rpc(["requesters", "read"], () => listAllRequesters()),
  "requesters.clientOptions": rpc(["requesters", "read"], () => listAllClients()),
  "requesters.create": rpc(["requesters", "create"], (_ctx, form: FormData) => createRequester(form), {
    form: [0],
  }),
  "requesters.update": rpc(
    ["requesters", "update"],
    (_ctx, id: unknown, form: FormData) => updateRequester(str(id), form),
    { form: [1] }
  ),
  "requesters.setStatus": rpc(["requesters", "update"], (_ctx, id: unknown, status: unknown) =>
    setRequesterStatus(str(id), status === true)
  ),
  "requesters.delete": rpc(["requesters", "delete"], (_ctx, id: unknown) => deleteRequester(str(id))),
  "requesters.bulkDelete": rpc(["requesters", "delete"], (_ctx, ids: unknown) => bulkDeleteRequesters(strList(ids))),

  "demandTypes.list": rpc(["demand_types", "read"], (ctx, params: unknown) =>
    listDemandTypes(listParams(params), ctx.organizationId)
  ),
  "demandTypes.all": rpc(["demand_types", "read"], () => listAllDemandTypes()),
  "demandTypes.create": rpc(["demand_types", "create"], (_ctx, form: FormData) => createDemandType(form), {
    form: [0],
  }),
  "demandTypes.update": rpc(
    ["demand_types", "update"],
    (_ctx, id: unknown, form: FormData) => updateDemandType(str(id), form),
    { form: [1] }
  ),
  "demandTypes.delete": rpc(["demand_types", "delete"], (_ctx, id: unknown) => deleteDemandType(str(id))),
  "demandTypes.bulkDelete": rpc(["demand_types", "delete"], (_ctx, ids: unknown) =>
    bulkDeleteDemandTypes(strList(ids))
  ),

  "analysts.list": rpc(["analysts", "read"], (ctx, params: unknown) =>
    listAnalysts(listParams(params), ctx.organizationId, ctx.allowedClientIds)
  ),
  "analysts.all": rpc(["analysts", "read"], () => listAllAnalysts()),
  "analysts.create": rpc(["analysts", "create"], (_ctx, form: FormData) => createAnalyst(form), { form: [0] }),
  "analysts.update": rpc(["analysts", "update"], (_ctx, id: unknown, form: FormData) => updateAnalyst(str(id), form), {
    form: [1],
  }),
  "analysts.setStatus": rpc(["analysts", "update"], (_ctx, id: unknown, status: unknown) =>
    setAnalystStatus(str(id), status === true)
  ),
  "analysts.delete": rpc(["analysts", "delete"], (_ctx, id: unknown) => deleteAnalyst(str(id))),
  "analysts.bulkDelete": rpc(["analysts", "delete"], (_ctx, ids: unknown) => bulkDeleteAnalysts(strList(ids))),
}
