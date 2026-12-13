import {
  createProject,
  updateProject,
  setProjectLifecycleStatus,
  deleteProject,
  bulkDeleteProjects,
  saveProjectRisk,
  deleteProjectRisk,
} from "@/actions/projects"
import {
  createProjectTask,
  quickCreateProjectTask,
  updateProjectTask,
  patchProjectTask,
  moveProjectTask,
  rescheduleProjectTask,
  deleteProjectTask,
  bulkDeleteProjectTasks,
  addTaskDependency,
  removeTaskDependency,
  addChecklistItem,
  reorderChecklistItems,
  updateChecklistItem,
  deleteChecklistItem,
  addTaskComment,
  deleteTaskComment,
} from "@/actions/project-tasks"
import {
  createCustomFieldDefinition,
  updateCustomFieldDefinition,
  deleteCustomFieldDefinition,
  setCustomFieldDefinitionStatus,
  bulkDeleteCustomFieldDefinitions,
  reorderCustomFieldDefinitions,
} from "@/actions/custom-fields"
import { getProjectById, getProjectPickerOptions, listProjectRisks, listProjects } from "@/queries/projects"
import { getProjectDashboard, getProjectTaskDetail, getProjectTaskOptions, listProjectTasks } from "@/queries/project-tasks"
import { listActiveCustomFieldDefinitions, listCustomFieldDefinitions } from "@/queries/custom-fields"
import { CUSTOM_FIELD_PARAM_PREFIX } from "@/lib/custom-fields"
import { parseWorkspaceParams } from "@/lib/project-workspace-params"
import { getTodayDateOnly } from "@/lib/export-period"
import { updateTag } from "@/lib/cache-invalidate"
import { hasPermission } from "@/lib/permissions"
import { listParams, rpc, str, strList, type RpcContext, type RpcModule } from "../define"

const read = ["projects", "read"] as const
const tasksUpdate = ["project_tasks", "update"] as const
const fields = "project_custom_fields"

const projectCtx = (ctx: RpcContext) => ({
  organizationId: ctx.organizationId,
  userId: ctx.userId,
  allowedClientIds: ctx.allowedClientIds,
})

const findProject = (ctx: RpcContext, id: unknown) => getProjectById(str(id), ctx.organizationId, ctx.allowedClientIds)

/** The workspace's task filters, sent as the same strings the web puts in the URL. */
function rawParams(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object") return {}
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])))
}

/**
 * Task actions revalidate the project header and the portfolio with stale-while-revalidate (fine for
 * a page already rendered); the app refetches right away, so those two must expire now.
 */
async function fresh<T>(projectId: unknown, action: Promise<T>): Promise<T> {
  const result = await action
  updateTag(`project-${str(projectId)}`)
  updateTag("projects")
  return result
}

/** The task sheet asks the action for the updated task; the app refetches instead. */
const noSheet = undefined

/**
 * Gestão de Projetos (app/(dashboard)/operations/projects): portfolio, settings form, task
 * workspace and Propriedades. The Mapeador has its own module.
 */
export const projects: RpcModule = {
  "projects.list": rpc(read, async (ctx, params: unknown) => {
    const defs = await listActiveCustomFieldDefinitions(ctx.organizationId, "PROJECT")
    const parsed = listParams(params)
    const allowed = new Set(["status", "health", "priority", "clientId", "managerId", "mine", ...defs.map((d) => `${CUSTOM_FIELD_PARAM_PREFIX}${d.id}`)])
    const filters = Object.fromEntries(
      Object.entries(parsed.filters ?? {}).flatMap(([k, v]) => (allowed.has(k) ? [[k, String(v)]] : []))
    )
    return listProjects({ ...parsed, sort: parsed.sort ?? { field: "updatedAt", direction: "desc" }, filters }, projectCtx(ctx), defs)
  }),
  /** Pickers of the list filters and of the form (clients, active contracts, users, property defs). */
  "projects.options": rpc(read, async (ctx) => {
    const [options, defs] = await Promise.all([
      getProjectPickerOptions(ctx.organizationId, ctx.allowedClientIds),
      listActiveCustomFieldDefinitions(ctx.organizationId, "PROJECT"),
    ])
    return {
      ...options,
      defs,
      can: {
        create: hasPermission(ctx.permissions, "projects", "create"),
        update: hasPermission(ctx.permissions, "projects", "update"),
        delete: hasPermission(ctx.permissions, "projects", "delete"),
      },
    }
  }),
  /** Everything the workspace header and every view share. */
  "projects.workspace": rpc(read, async (ctx, id: unknown) => {
    const project = await findProject(ctx, id)
    if (!project) return null
    const [taskDefs, projectDefs, picker, taskOptions] = await Promise.all([
      listActiveCustomFieldDefinitions(ctx.organizationId, "TASK"),
      listActiveCustomFieldDefinitions(ctx.organizationId, "PROJECT"),
      getProjectPickerOptions(ctx.organizationId, ctx.allowedClientIds),
      getProjectTaskOptions(project.id, projectCtx(ctx)),
    ])
    const can = (resource: string, action: string) => hasPermission(ctx.permissions, resource, action)
    return {
      project,
      taskDefs,
      projectDefs,
      users: picker.users,
      taskOptions,
      currentUserId: ctx.userId,
      today: getTodayDateOnly().toISOString().slice(0, 10),
      can: {
        createTask: can("project_tasks", "create"),
        updateTask: can("project_tasks", "update"),
        deleteTask: can("project_tasks", "delete"),
        updateProject: can("projects", "update"),
        createDemand: can("demands", "create"),
        updateDemand: can("demands", "update"),
      },
    }
  }),
  "projects.tasks": rpc(read, async (ctx, id: unknown, filters: unknown) => {
    const project = await findProject(ctx, id)
    if (!project) return []
    const defs = await listActiveCustomFieldDefinitions(ctx.organizationId, "TASK")
    const workspace = parseWorkspaceParams(rawParams(filters), project.settings)
    return listProjectTasks(project.id, workspace.filters, projectCtx(ctx), defs)
  }),
  "projects.task": rpc(read, async (ctx, projectId: unknown, taskId: unknown) => {
    const project = await findProject(ctx, projectId)
    return project ? getProjectTaskDetail(str(taskId), project.id, projectCtx(ctx)) : null
  }),
  "projects.dashboard": rpc(read, async (ctx, id: unknown) => {
    const project = await findProject(ctx, id)
    return project ? getProjectDashboard(project.id, projectCtx(ctx)) : null
  }),
  "projects.risks": rpc(read, async (ctx, id: unknown) => {
    // listProjectRisks takes no tenant: the project lookup is the access check.
    const project = await findProject(ctx, id)
    return project ? listProjectRisks(project.id) : []
  }),

  "projects.create": rpc(["projects", "create"], (_ctx, input: unknown) => createProject(input)),
  "projects.update": rpc(["projects", "update"], (_ctx, id: unknown, input: unknown) => updateProject(str(id), input)),
  "projects.setStatus": rpc(["projects", "update"], (_ctx, id: unknown, status: unknown) =>
    setProjectLifecycleStatus(str(id), { status })
  ),
  "projects.delete": rpc(["projects", "delete"], (_ctx, id: unknown) => deleteProject(str(id))),
  "projects.bulkDelete": rpc(["projects", "delete"], (_ctx, ids: unknown) => bulkDeleteProjects(strList(ids))),
  "projects.saveRisk": rpc(["projects", "update"], (_ctx, id: unknown, riskId: unknown, input: unknown) =>
    saveProjectRisk(str(id), str(riskId) || null, input)
  ),
  "projects.deleteRisk": rpc(["projects", "update"], (_ctx, id: unknown, riskId: unknown) => deleteProjectRisk(str(id), str(riskId))),

  "projects.createTask": rpc(["project_tasks", "create"], (_ctx, id: unknown, input: unknown) => fresh(id, createProjectTask(str(id), input))),
  "projects.quickCreateTask": rpc(["project_tasks", "create"], (_ctx, id: unknown, input: unknown) =>
    fresh(id, quickCreateProjectTask(str(id), input, noSheet))
  ),
  "projects.updateTask": rpc(tasksUpdate, (_ctx, id: unknown, taskId: unknown, input: unknown) =>
    fresh(id, updateProjectTask(str(id), str(taskId), input))
  ),
  "projects.patchTask": rpc(tasksUpdate, (_ctx, id: unknown, taskId: unknown, input: unknown) =>
    fresh(id, patchProjectTask(str(id), str(taskId), input, noSheet))
  ),
  "projects.moveTask": rpc(tasksUpdate, (_ctx, id: unknown, taskId: unknown, input: unknown) =>
    fresh(id, moveProjectTask(str(id), str(taskId), input, noSheet))
  ),
  "projects.rescheduleTask": rpc(tasksUpdate, (_ctx, id: unknown, taskId: unknown, input: unknown) =>
    fresh(id, rescheduleProjectTask(str(id), str(taskId), input))
  ),
  "projects.deleteTask": rpc(["project_tasks", "delete"], (_ctx, id: unknown, taskId: unknown) =>
    fresh(id, deleteProjectTask(str(id), str(taskId)))
  ),
  "projects.bulkDeleteTasks": rpc(["project_tasks", "delete"], (_ctx, id: unknown, ids: unknown) =>
    fresh(id, bulkDeleteProjectTasks(str(id), strList(ids)))
  ),
  "projects.addDependency": rpc(tasksUpdate, (_ctx, id: unknown, input: unknown) => fresh(id, addTaskDependency(str(id), input, noSheet))),
  "projects.removeDependency": rpc(tasksUpdate, (_ctx, id: unknown, dependencyId: unknown) =>
    fresh(id, removeTaskDependency(str(id), str(dependencyId), noSheet))
  ),
  "projects.addChecklistItem": rpc(tasksUpdate, (_ctx, id: unknown, taskId: unknown, input: unknown, layout: unknown) =>
    fresh(id, addChecklistItem(str(id), str(taskId), input, layout, noSheet))
  ),
  "projects.reorderChecklist": rpc(tasksUpdate, (_ctx, id: unknown, taskId: unknown, layout: unknown) =>
    fresh(id, reorderChecklistItems(str(id), str(taskId), layout, noSheet))
  ),
  "projects.updateChecklistItem": rpc(tasksUpdate, (_ctx, id: unknown, itemId: unknown, data: unknown) => {
    const { done, title } = (data ?? {}) as { done?: unknown; title?: unknown }
    return fresh(id, updateChecklistItem(
      str(id),
      str(itemId),
      { done: typeof done === "boolean" ? done : undefined, title: typeof title === "string" ? title : undefined },
      noSheet
    ))
  }),
  "projects.deleteChecklistItem": rpc(tasksUpdate, (_ctx, id: unknown, itemId: unknown, keepChildren: unknown) =>
    fresh(id, deleteChecklistItem(str(id), str(itemId), keepChildren === true, noSheet))
  ),
  "projects.addComment": rpc(tasksUpdate, (_ctx, id: unknown, taskId: unknown, content: unknown) =>
    fresh(id, addTaskComment(str(id), str(taskId), { content }, noSheet))
  ),
  "projects.deleteComment": rpc(tasksUpdate, (_ctx, id: unknown, commentId: unknown) =>
    fresh(id, deleteTaskComment(str(id), str(commentId), noSheet))
  ),

  // Projetos › Propriedades. Its own module name on the app side would not refresh the projects
  // screens, which render the same definitions, so it lives under "projects".
  "projects.fields": rpc([fields, "read"], (ctx, params: unknown) => listCustomFieldDefinitions(listParams(params), ctx.organizationId)),
  "projects.fieldOrder": rpc([fields, "read"], async (ctx) => ({
    PROJECT: await listActiveCustomFieldDefinitions(ctx.organizationId, "PROJECT"),
    TASK: await listActiveCustomFieldDefinitions(ctx.organizationId, "TASK"),
  })),
  "projects.createField": rpc([fields, "create"], (_ctx, input: unknown) => createCustomFieldDefinition(input)),
  "projects.updateField": rpc([fields, "update"], (_ctx, id: unknown, input: unknown) => updateCustomFieldDefinition(str(id), input)),
  "projects.setFieldStatus": rpc([fields, "update"], (_ctx, id: unknown, status: unknown) =>
    setCustomFieldDefinitionStatus(str(id), status === true)
  ),
  "projects.deleteField": rpc([fields, "delete"], (_ctx, id: unknown) => deleteCustomFieldDefinition(str(id))),
  "projects.bulkDeleteFields": rpc([fields, "delete"], (_ctx, ids: unknown) => bulkDeleteCustomFieldDefinitions(strList(ids))),
  "projects.reorderFields": rpc([fields, "update"], (_ctx, input: unknown) => reorderCustomFieldDefinitions(input)),
}
