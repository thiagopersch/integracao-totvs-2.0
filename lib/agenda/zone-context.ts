/**
 * Server only: the time zone of the request being handled, one per async call chain so two people
 * never see each other's. `agendaTimeZone()` reads it.
 */
import { AsyncLocalStorage } from "node:async_hooks"

const holder = globalThis as { agendaZone?: AsyncLocalStorage<string> }
const storage = (holder.agendaZone ??= new AsyncLocalStorage<string>())

export const runInTimeZone = <T>(zone: string, work: () => T): T => storage.run(zone, work)

/** The zone a caller already set for this call chain (the mobile app sends its own), if any. */
export const currentTimeZone = (): string | undefined => storage.getStore()
