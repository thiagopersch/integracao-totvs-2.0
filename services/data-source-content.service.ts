import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { DocPage } from "@/lib/data-sources/manual";

const MAX_CONTENT_CHARS = 200_000;
// Prisma's 5 s default is too short for 20 large pages.
const TRANSACTION_TIMEOUT_MS = 30_000;

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Replaces a data source's snapshot with these pages (downloaded or provided by hand) and marks it
 * synced. The caller has already checked that the source belongs to the organization.
 */
export async function storeDataSourcePages(dataSourceId: string, pages: DocPage[]) {
  const now = new Date();
  await prisma.$transaction(
    async (tx) => {
      for (const page of pages) {
        const content = page.text.slice(0, MAX_CONTENT_CHARS);
        const data = { title: page.title.slice(0, 500), content, contentHash: hash(content), fetchedAt: now };
        await tx.dataSourcePage.upsert({
          where: { dataSourceId_url: { dataSourceId, url: page.url } },
          create: { dataSourceId, url: page.url, ...data },
          update: data,
        });
      }
      await tx.dataSourcePage.deleteMany({ where: { dataSourceId, url: { notIn: pages.map((p) => p.url) } } });
      await tx.dataSource.update({
        where: { id: dataSourceId },
        data: { syncStatus: "OK", syncError: null, syncedAt: now, pageCount: pages.length },
      });
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
}
