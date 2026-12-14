import { Suspense } from "react"
import { notFound } from "next/navigation"
import { DocumentEditor } from "@/components/data-sources/document-editor"
import { FormSkeleton } from "@/components/shared/skeletons"
import { requirePermission } from "@/lib/rbac"
import { hasPermission } from "@/lib/permissions"
import { dataSourceDocumentService } from "@/services/data-source-document.service"

export default function DataSourceDocumentPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="p-4 md:p-6">
      <Suspense fallback={<FormSkeleton />}>
        <DocumentContent params={params} />
      </Suspense>
    </div>
  )
}

async function DocumentContent({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, ctx] = await Promise.all([params, requirePermission("data_sources", "read")])
  const document = await dataSourceDocumentService.get(ctx.organizationId, id).catch(() => null)
  if (!document) notFound()

  return (
    <DocumentEditor
      key={id}
      id={id}
      title={document.title}
      category={document.category}
      content={document.content}
      version={document.version}
      canEdit={hasPermission(ctx.permissions, "data_sources", "update")}
    />
  )
}
