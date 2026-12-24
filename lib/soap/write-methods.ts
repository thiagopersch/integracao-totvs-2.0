// Which SOAP methods change data on the TOTVS side. Client-safe.
const WRITE_METHODS = new Set([
  "SAVERECORD",
  "DELETERECORD",
  "DELETERECORDBYKEY",
  "EXECUTEPROCESS",
  "EXECUTEWITHXMLPARAMS",
  "EXECUTEWITHXMLPARAMSASYNC",
])

export function isSoapWriteMethod(method: string | null | undefined): boolean {
  return WRITE_METHODS.has((method ?? "").toUpperCase())
}
