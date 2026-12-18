/**
 * JSON → nodes/edges for the "Grafo" tab (JSON Crack style): one node per object/array, listing its
 * scalar fields as rows; nested objects/arrays become child nodes linked by an edge labelled with the key.
 * Pure and client-safe; the layout (elkjs) happens in the component.
 */

export interface GraphRow {
  key: string
  value: string
  kind: "string" | "number" | "boolean" | "null"
}

export interface GraphNode {
  id: string
  /** "object" | "array" — arrays list their scalar items as rows keyed by index. */
  type: "object" | "array"
  title: string
  rows: GraphRow[]
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  label: string
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** True when the node limit was hit and part of the document is not drawn. */
  truncated: boolean
}

export const MAX_GRAPH_NODES = 400
const MAX_VALUE_CHARS = 60

const isContainer = (v: unknown): v is object => !!v && typeof v === "object"

function scalarRow(key: string, value: unknown): GraphRow {
  if (value === null || value === undefined) return { key, value: "null", kind: "null" }
  if (typeof value === "number") return { key, value: String(value), kind: "number" }
  if (typeof value === "boolean") return { key, value: String(value), kind: "boolean" }
  const text = String(value)
  return { key, value: text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS)}…` : text, kind: "string" }
}

export function buildGraph(data: unknown, maxNodes = MAX_GRAPH_NODES): GraphData {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  let truncated = false

  // Breadth-first so the cut (when too big) drops the deepest levels first.
  const queue: { value: object; title: string; parent?: string; edgeLabel?: string }[] = []
  if (isContainer(data)) queue.push({ value: data, title: "raiz" })
  else
    return { nodes: [{ id: "n0", type: "object", title: "raiz", rows: [scalarRow("valor", data)] }], edges, truncated }

  while (queue.length) {
    const { value, title, parent, edgeLabel } = queue.shift()!
    if (nodes.length >= maxNodes) {
      truncated = true
      break
    }
    const id = `n${nodes.length}`
    const isArray = Array.isArray(value)
    const entries: [string, unknown][] = isArray
      ? (value as unknown[]).map((v, i) => [String(i), v])
      : Object.entries(value as Record<string, unknown>)
    const rows: GraphRow[] = []
    const children: { key: string; value: object }[] = []
    for (const [key, v] of entries) {
      if (isContainer(v)) children.push({ key, value: v })
      else rows.push(scalarRow(key, v))
    }
    nodes.push({
      id,
      type: isArray ? "array" : "object",
      title: isArray ? `${title} [${entries.length}]` : title,
      rows,
    })
    if (parent) edges.push({ id: `e${parent}-${id}`, source: parent, target: id, label: edgeLabel ?? "" })
    for (const child of children) {
      const childTitle = Array.isArray(child.value) ? child.key : isArray ? `${title}[${child.key}]` : child.key
      queue.push({ value: child.value, title: childTitle, parent: id, edgeLabel: child.key })
    }
  }
  return { nodes, edges, truncated }
}
