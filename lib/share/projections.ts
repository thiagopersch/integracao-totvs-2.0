/**
 * What a share-link visitor may see. Every public payload goes through a projection built from an
 * explicit allow-list: a field added to the internal model later never reaches the client by accident.
 */

type Named = { id: string; name: string; color: string };

/** Subset of the demand include (`demandIncludeRelations`) the projection reads. */
export type DemandSource = {
  id: string;
  name: string;
  date: Date;
  durationMinutes: number;
  priority: string;
  status: string;
  client: Named | null;
  branch?: { name: string } | null;
  demandAnalysts: { analyst: Named }[];
  demandRequesters: { requester: Named }[];
  demandDepartments: { department: Named }[];
  demandDemandTypes: { demandType: Named }[];
  project: { code: string; name: string; color: string } | null;
};

export type ShareNamed = { id: string; name: string; color: string };

export type ShareDemandRow = {
  id: string;
  name: string;
  /** yyyy-MM-dd (date-only value, UTC). */
  date: string;
  durationMinutes: number;
  priority: string;
  status: string;
  /** Filial name; empty when the demand has none. */
  branch: string;
  analysts: ShareNamed[];
  requesters: ShareNamed[];
  departments: ShareNamed[];
  types: ShareNamed[];
  project: { code: string; name: string; color: string } | null;
};

const pickNamed = ({ id, name, color }: Named): ShareNamed => ({ id, name, color });

/**
 * Demand → public row. Deliberately left out: `description`, `notes`, hours/time of day, recurrence,
 * project task, tags and the analyst's `userId`/e-mail.
 */
export function projectShareDemand(demand: DemandSource): ShareDemandRow {
  return {
    id: demand.id,
    name: demand.name,
    date: demand.date.toISOString().slice(0, 10),
    durationMinutes: demand.durationMinutes,
    priority: demand.priority,
    status: demand.status,
    branch: demand.branch?.name ?? "",
    analysts: demand.demandAnalysts.map((l) => pickNamed(l.analyst)),
    requesters: demand.demandRequesters.map((l) => pickNamed(l.requester)),
    departments: demand.demandDepartments.map((l) => pickNamed(l.department)),
    types: demand.demandDemandTypes.map((l) => pickNamed(l.demandType)),
    project: demand.project ? { code: demand.project.code, name: demand.project.name, color: demand.project.color } : null,
  };
}
