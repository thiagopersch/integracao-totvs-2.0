"use client"

import { useEffect, useMemo, useState } from "react"
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react"
import ELK from "elkjs/lib/elk.bundled.js"
import "@xyflow/react/dist/style.css"
import { Skeleton } from "@/components/ui/skeleton"
import { useAppTheme } from "@/hooks/use-app-theme"
import { buildGraph, type GraphNode } from "@/lib/rubeus-crm/response-graph"
import { cn } from "@/utils/cn"

/** "Grafo" tab: the response as boxes and arrows (JSON Crack style), laid out left → right with ELK. */

const NODE_WIDTH = 260
const HEADER_H = 26
const ROW_H = 18
const MAX_ROWS = 14

type JsonNodeData = { node: GraphNode } & Record<string, unknown>

const VALUE_TONE = {
  string: "text-emerald-600 dark:text-emerald-400",
  number: "text-sky-600 dark:text-sky-400",
  boolean: "text-amber-600 dark:text-amber-400",
  null: "text-muted-foreground",
} as const

function JsonNode({ data }: NodeProps<Node<JsonNodeData>>) {
  const { node } = data
  const shown = node.rows.slice(0, MAX_ROWS)
  return (
    <div className="rounded-md border border-border bg-card text-xs shadow-sm" style={{ width: NODE_WIDTH }}>
      <Handle type="target" position={Position.Left} className="opacity-0!" />
      <div
        className={cn(
          "truncate border-b border-border px-2 font-semibold",
          node.type === "array" ? "text-violet-600 dark:text-violet-400" : "text-foreground"
        )}
        style={{ height: HEADER_H, lineHeight: `${HEADER_H}px` }}
      >
        {node.title}
      </div>
      {shown.map((row) => (
        <div key={row.key} className="flex gap-2 px-2 font-mono" style={{ height: ROW_H, lineHeight: `${ROW_H}px` }}>
          <span className="shrink-0 text-muted-foreground">{row.key}:</span>
          <span className={cn("truncate", VALUE_TONE[row.kind])}>
            {row.kind === "string" ? `"${row.value}"` : row.value}
          </span>
        </div>
      ))}
      {node.rows.length > shown.length && (
        <div className="px-2 text-muted-foreground" style={{ height: ROW_H, lineHeight: `${ROW_H}px` }}>
          +{node.rows.length - shown.length} campos…
        </div>
      )}
      <Handle type="source" position={Position.Right} className="opacity-0!" />
    </div>
  )
}

const nodeTypes = { json: JsonNode }
const heightOf = (node: GraphNode) =>
  HEADER_H + Math.min(node.rows.length, MAX_ROWS) * ROW_H + (node.rows.length > MAX_ROWS ? ROW_H : 0) + 4

interface Laid {
  /** The graph this layout belongs to: a layout of an older answer counts as "still loading". */
  source: unknown
  nodes: Node<JsonNodeData>[]
  edges: Edge[]
}

export function ResponseGraph({ data }: { data: unknown }) {
  const { resolvedTheme } = useAppTheme()
  const graph = useMemo(() => buildGraph(data), [data])
  const [laid, setLaid] = useState<Laid | null>(null)

  useEffect(() => {
    let cancelled = false
    const elk = new ELK()
    void elk
      .layout({
        id: "root",
        layoutOptions: {
          "elk.algorithm": "layered",
          "elk.direction": "RIGHT",
          "elk.spacing.nodeNode": "24",
          "elk.layered.spacing.nodeNodeBetweenLayers": "70",
        },
        children: graph.nodes.map((n) => ({ id: n.id, width: NODE_WIDTH, height: heightOf(n) })),
        edges: graph.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
      })
      .then((result) => {
        if (cancelled) return
        const position = new Map((result.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]))
        setLaid({
          source: graph,
          nodes: graph.nodes.map((n) => ({
            id: n.id,
            type: "json",
            position: position.get(n.id) ?? { x: 0, y: 0 },
            data: { node: n },
            draggable: true,
          })),
          edges: graph.edges.map((e) => ({
            id: e.id,
            source: e.source,
            target: e.target,
            label: e.label,
            type: "smoothstep",
            style: { strokeWidth: 1.25 },
            labelStyle: { fontSize: 10 },
          })),
        })
      })
      .catch(() => {
        if (!cancelled) setLaid({ source: graph, nodes: [], edges: [] })
      })
    return () => {
      cancelled = true
    }
  }, [graph])

  if (!laid || laid.source !== graph) return <Skeleton className="h-full min-h-96 w-full" />
  return (
    <div className="flex h-full min-h-96 flex-col gap-1">
      {graph.truncated && (
        <p className="text-xs text-muted-foreground">
          Resposta grande: o grafo mostra só os primeiros {graph.nodes.length} blocos. Use as outras abas para ver tudo.
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-input">
        <ReactFlow
          nodes={laid.nodes}
          edges={laid.edges}
          nodeTypes={nodeTypes}
          style={{ colorScheme: resolvedTheme === "dark" ? "dark" : "light" }}
          fitView
          minZoom={0.05}
          nodesConnectable={false}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={20} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable className="hidden md:block" />
        </ReactFlow>
      </div>
    </div>
  )
}
