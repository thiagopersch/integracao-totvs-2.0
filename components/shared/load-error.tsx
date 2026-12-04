"use client"

import { RefreshCw, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

/** Friendly failure of one block of a page, with the way to try again. */
export function LoadError({ title = "Não foi possível carregar", message, onRetry }: { title?: string; message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{message}</p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="w-fit">
          <RefreshCw className="size-4" /> Tentar novamente
        </Button>
      </AlertDescription>
    </Alert>
  )
}
