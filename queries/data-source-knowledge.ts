// Cached documentation snapshot the AI draws on. Not a "use server" module (takes organizationId).

import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { KnowledgePage } from "@/lib/data-sources/retrieve";

/** Pages of every active, non-deleted data source of the organization (active category too). */
export async function getKnowledgePages(organizationId: string): Promise<KnowledgePage[]> {
  "use cache";
  cacheTag("data-source-knowledge");
  cacheLife("hours");
  const pages = await prisma.dataSourcePage.findMany({
    where: {
      dataSource: { organizationId, status: true, deletedAt: null, category: { status: true, deletedAt: null } },
    },
    select: {
      url: true,
      title: true,
      content: true,
      dataSource: { select: { title: true, category: { select: { name: true } } } },
    },
    orderBy: [{ dataSourceId: "asc" }, { url: "asc" }],
  });
  return pages.map((p) => ({
    sourceTitle: p.dataSource.title,
    category: p.dataSource.category.name,
    url: p.url,
    title: p.title,
    content: p.content,
  }));
}
