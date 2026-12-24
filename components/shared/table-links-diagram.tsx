"use client"

import { useEffect, useMemo, useState } from "react"
import { Background, Controls, ReactFlow, type Edge, type Node } from "@xyflow/react"
import "@xyflow/react/dist/style.css"
import { getTableNeighbours, searchTableLinkTables } from "@/actions/totvs-table-links"
import { TotvsDictionaryTableSelect } from "@/components/shared/totvs-dictionary-table-select"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useAppTheme } from "@/hooks/use-app-theme"
import { tableDiagram } from "@/lib/table-diagram"
import { toast } from "@/lib/toast"

type Links = Awaited<ReturnType<typeof getTableNeighbours>>

function Diagram({ table, onPick }: { table: string; onPick: (table: string) => void }) {
  const [links, setLinks] = useState<Links | null>(null)
  const { resolvedTheme } = useAppTheme()

  useEffect(() => {
    getTableNeighbours(table)
      .then(setLinks)
      .catch(() => toast.error("Não foi possível carregar os relacionamentos"))
  }, [table])

  const graph = useMemo(() => (links ? tableDiagram(table, links) : null), [table, links])

  if (!graph) return <Skeleton className="h-[60vh] w-full" />
  if (graph.nodes.length === 1) return <p className="text-sm text-muted-foreground">Nenhum relacionamento para {table}.</p>
  return (
    <div className="h-[60vh] w-full overflow-hidden rounded-lg bg-muted">
      <ReactFlow
        nodes={graph.nodes as Node[]}
        edges={graph.edges as Edge[]}
        onNodeClick={(_, node) => onPick(node.id)}
        style={{ colorScheme: resolvedTheme === "dark" ? "dark" : "light" }}
        fitView
        minZoom={0.1}
        nodesConnectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}

export function TableLinksDiagramDialog({ open, onOpenChange, initialTable }: { open: boolean; onOpenChange: (open: boolean) => void; initialTable: string }) {
  const [picked, setPicked] = useState("")
  const table = picked || initialTable
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Diagrama de relacionamentos</DialogTitle>
          <DialogDescription>Mestres à esquerda, filhas à direita. Clique em uma tabela para centralizar nela.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <TotvsDictionaryTableSelect id="diagram-table" value={table} onChange={setPicked} searchTables={searchTableLinkTables} />
          {open && (table ? <Diagram key={table} table={table} onPick={setPicked} /> : <p className="text-sm text-muted-foreground">Escolha uma tabela.</p>)}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
