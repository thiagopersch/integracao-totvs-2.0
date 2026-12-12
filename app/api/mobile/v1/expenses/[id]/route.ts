import { deleteExpense, updateExpense } from "@/actions/expenses"
import { mobileRoute, readJson, toFormData, unwrapAction } from "@/lib/mobile-api"

type Params = { id: string }

/**
 * Edit. updateExpense reads absent client/project as "none" (clears them), so the app always sends
 * the whole expense, `projectId` included as it was loaded.
 */
export const PATCH = mobileRoute<Params>(async (request, { id }) => {
  const body = await readJson(request)
  unwrapAction(
    await updateExpense(
      id,
      toFormData({
        category: typeof body.category === "string" ? body.category : undefined,
        description: typeof body.description === "string" ? body.description : undefined,
        amount: typeof body.amount === "number" ? body.amount : undefined,
        period: typeof body.period === "string" ? body.period : undefined,
        clientId: typeof body.clientId === "string" ? body.clientId : null,
        projectId: typeof body.projectId === "string" ? body.projectId : null,
      })
    )
  )
  return { ok: true }
})

export const DELETE = mobileRoute<Params>(async (_request, { id }) => {
  unwrapAction(await deleteExpense(id))
  return { ok: true }
})
