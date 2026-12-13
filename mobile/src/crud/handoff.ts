/**
 * The record a list hands to its edit form. Lists already hold the full row, so the form opens
 * instantly without another request (and without squeezing JSON into route params).
 */
import type { Item } from "./types"

const pending = new Map<string, Item>()

export function handOff(entity: string, item: Item) {
  pending.set(`${entity}:${item.id}`, item)
}

export function takeHandOff(entity: string, id: string): Item | undefined {
  const key = `${entity}:${id}`
  const item = pending.get(key)
  pending.delete(key)
  return item
}
