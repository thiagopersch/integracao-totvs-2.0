import type { Metadata } from "next"
import { Suspense } from "react"
import { ShareHeader, type ShareNavItem } from "@/components/share/share-header"
import { ShareUnavailable } from "@/components/share/share-unavailable"
import { Skeleton } from "@/components/ui/skeleton"
import { prisma } from "@/lib/prisma"
import { tryGetShareContext } from "@/lib/share/context"
import { SHARE_FEATURE_LABELS, type ShareFeature } from "@/lib/share/features"

export const metadata: Metadata = {
  title: "Acesso compartilhado",
  robots: { index: false, follow: false, nocache: true },
}

const FEATURE_PATH: Record<ShareFeature, string> = {
  LOGS: "logs",
  DEMANDS: "demands",
  CHECKLIST: "checklist",
  DOCS: "docs",
  REQUESTS: "requests",
  CLOSING: "closing",
}

async function ShareFrame({ params, children }: { params: Promise<{ publicId: string }>; children: React.ReactNode }) {
  const { publicId } = await params
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />

  const client = await prisma.client.findUnique({ where: { id: ctx.clientId }, select: { name: true, image: true } })
  const base = `/share/${publicId}`
  const nav: ShareNavItem[] = [
    { href: base, label: "Visão geral" },
    ...ctx.features.map((feature) => ({ href: `${base}/${FEATURE_PATH[feature]}`, label: SHARE_FEATURE_LABELS[feature] })),
  ]

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <ShareHeader
        publicId={publicId}
        clientName={client?.name ?? ""}
        clientImage={client?.image ?? null}
        linkName={ctx.linkName}
        expiresAt={ctx.expiresAt?.toISOString() ?? null}
        nav={nav}
      />
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">{children}</main>
    </div>
  )
}

export default function ShareLayout({
  params,
  children,
}: {
  params: Promise<{ publicId: string }>
  children: React.ReactNode
}) {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-6">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <ShareFrame params={params}>{children}</ShareFrame>
    </Suspense>
  )
}
