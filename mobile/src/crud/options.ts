/** Loads the options of a select described by an OptionSource (fixed list or rpc). */
import { useRpc } from "@/api/rpc"
import type { PickerOption } from "@/components/picker"

import type { Item, OptionSource } from "./types"

const toOption = (row: Item): PickerOption => ({
  id: row.id,
  name: String(row.name ?? row.label ?? row.id),
  color: typeof row.color === "string" ? row.color : undefined,
  inactive: row.status === false || row.active === false,
})

export function useOptions(
  source: OptionSource | undefined,
  filter?: (row: Item) => boolean,
  search = ""
): { options: PickerOption[]; loading: boolean } {
  const remote = source && !Array.isArray(source) ? source : null
  const args = remote?.search ? [search] : (remote?.args ?? [])
  const query = useRpc<Item[]>(remote?.rpc ?? "none", args, {
    enabled: !!remote,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  })
  if (!source) return { options: [], loading: false }
  if (Array.isArray(source)) return { options: source, loading: false }
  const rows = Array.isArray(query.data) ? query.data : []
  return { options: (filter ? rows.filter(filter) : rows).map(remote?.map ?? toOption), loading: query.isPending }
}
