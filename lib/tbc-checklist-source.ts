import {
  fetchChecklistMainRecords,
  fetchChecklistMainView,
  fetchChecklistRelatedTable,
} from "@/actions/integrations/tbc-checklist"

/** Which saved checklist and processo a read belongs to — the share-link handlers need it to check
 *  the request against the whitelist; the internal source ignores it. */
export type ChecklistTarget = { checklistId: string; processoId: string }

type MainViewInput = Parameters<typeof fetchChecklistMainView>[0]
type MainRecordsInput = Parameters<typeof fetchChecklistMainRecords>[0]
type RelatedTableInput = Parameters<typeof fetchChecklistRelatedTable>[0]

/**
 * Where the checklist screen reads TOTVS data from: the signed-in user's Server Actions (default),
 * or a share link's own route handlers. Both answer with the actions' result shapes.
 */
export type ChecklistDataSource = {
  mainView(input: MainViewInput, target: ChecklistTarget): ReturnType<typeof fetchChecklistMainView>
  mainRecords(input: MainRecordsInput, target: ChecklistTarget): ReturnType<typeof fetchChecklistMainRecords>
  relatedTable(input: RelatedTableInput, target: ChecklistTarget): ReturnType<typeof fetchChecklistRelatedTable>
}

export const internalChecklistSource: ChecklistDataSource = {
  mainView: (input) => fetchChecklistMainView(input),
  mainRecords: (input) => fetchChecklistMainRecords(input),
  relatedTable: (input) => fetchChecklistRelatedTable(input),
}
