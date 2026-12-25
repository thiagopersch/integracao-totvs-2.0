"use client"

import { useEffect } from "react"
import { LoadError } from "@/components/shared/load-error"
import { reportClientError } from "@/lib/monitoring/capture"

/** Any page of the app that fails to render or loses a Server Action: say so and offer a retry. */
export default function DashboardError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
    reportClientError(error)
  }, [error])

  const digest = (error as { digest?: string } | null)?.digest
  return (
    <div className="p-4 md:p-6">
      <LoadError
        title="Esta tela não pôde ser carregada"
        message={`Ocorreu uma falha no servidor. Tente de novo em instantes${digest ? ` (código ${digest})` : ""}.`}
        onRetry={retry}
      />
    </div>
  )
}
