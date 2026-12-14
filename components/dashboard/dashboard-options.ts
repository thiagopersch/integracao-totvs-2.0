import { getDashboardUsageOptions, type DashboardUsageOptions } from "@/actions/dashboard"

let optionsPromise: Promise<DashboardUsageOptions> | null = null

/** Clients, analysts and branches of the dashboard — one request per page load. */
export function loadOptions() {
  optionsPromise ??= getDashboardUsageOptions().catch((e) => {
    optionsPromise = null
    throw e
  })
  return optionsPromise
}
