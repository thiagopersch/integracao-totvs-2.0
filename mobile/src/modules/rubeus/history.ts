/** Saves a finished run in the client's history, like the web tools do (never the session cookie). */
import { rpcWithTimeout } from "@/api/rpc"

export type RubeusTool = "DOCS" | "SQL_DOCS" | "LOGIC_DOCS" | "COMPARE" | "FIELD_SEARCH" | "LOG_ANALYSIS" | "FORM_TESTS"

export async function saveGeneration(input: {
  clientId: string
  tool: RubeusTool
  title: string
  params: Record<string, unknown>
  result: unknown
}) {
  await rpcWithTimeout(120_000, "rubeus.saveGeneration", { ...input, title: input.title.slice(0, 300) })
}

/** The web's DEFAULT_STYLE (lib/ps-docs/types): saved runs reopen there with it. */
export const DEFAULT_STYLE = {
  titleFont: "Poppins",
  bodyFont: "Poppins",
  title1Color: "#1fa7a6",
  title2Color: "#666666",
  title3Color: "#434343",
  textColor: "#434343",
  followAppTheme: false,
}
