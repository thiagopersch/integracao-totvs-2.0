"use client"

import "./globals.css"
import { useEffect } from "react"
import { reportClientError } from "@/lib/monitoring/capture"

/**
 * Last resort: the root layout itself failed, so there is no theme provider or app chrome here —
 * plain elements only.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error)
    reportClientError(error)
  }, [error])

  const digest = (error as { digest?: string } | null)?.digest
  return (
    <html lang="pt-BR">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <title>Falha no sistema</title>
        <h1 className="text-xl font-semibold">Não foi possível carregar o sistema</h1>
        <p>Tente de novo em instantes{digest ? ` (código ${digest})` : ""}.</p>
        <button type="button" onClick={() => retry()} className="rounded-md border px-4 py-2">
          Tentar novamente
        </button>
      </body>
    </html>
  )
}
