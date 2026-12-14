"use server";

import { updateTag } from "@/lib/cache-invalidate";
import { requirePermission } from "@/lib/rbac";
import { auditService } from "@/services/audit.service";
import { dataSourceDocumentService } from "@/services/data-source-document.service";

export async function saveDataSourceDocument(id: string, content: unknown, version: number) {
  const { organizationId, userId } = await requirePermission("data_sources", "update");
  try {
    const result = await dataSourceDocumentService.save(organizationId, userId, id, content, version);
    await auditService.log({ action: "UPDATE", entity: "DataSourceDocument", entityId: id, newData: { version: result.version } });
    for (const tag of ["dataSources", `dataSource-${id}`, "data-source-knowledge"]) updateTag(tag);
    return { success: true as const, ...result };
  } catch (error) {
    return { success: false as const, error: (error as Error).message };
  }
}
