import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { fetchDocPage } from "@/lib/data-sources/fetch-docs";
import { extractPage } from "@/lib/data-sources/extract";
import { pickChildLinks } from "@/lib/data-sources/children";

const DELAY_BETWEEN_PAGES_MS = 400;
const MAX_CONTENT_CHARS = 200_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

export interface SyncResult {
  success: boolean;
  pageCount: number;
  warnings: string[];
  error?: string;
}

/**
 * Downloads a data source's page (and, when enabled, its child pages — one level, same origin and
 * path prefix) and stores the extracted text as the snapshot the AI draws on. The root page must
 * succeed; a failing child only adds a warning. Pages that disappeared are removed.
 */
export const dataSourceSyncService = {
  async sync(organizationId: string, id: string): Promise<SyncResult> {
    const source = await prisma.dataSource.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!source) return { success: false, pageCount: 0, warnings: [], error: "Fonte de dados não encontrada" };

    const warnings: string[] = [];
    try {
      const rootHtml = await fetchDocPage(source.link);
      const root = extractPage(rootHtml, source.link);
      if (!root.text) throw new Error("Não foi possível extrair texto da página");

      const pages: { url: string; title: string; text: string }[] = [{ url: source.link, title: root.title, text: root.text }];

      if (source.includeChildren) {
        for (const childUrl of pickChildLinks(source.link, root.links)) {
          await sleep(DELAY_BETWEEN_PAGES_MS);
          try {
            const child = extractPage(await fetchDocPage(childUrl), childUrl);
            if (child.text) pages.push({ url: childUrl, title: child.title, text: child.text });
          } catch (error) {
            warnings.push(`${childUrl}: ${(error as Error).message}`);
          }
        }
      }

      const now = new Date();
      await prisma.$transaction(async (tx) => {
        for (const page of pages) {
          const content = page.text.slice(0, MAX_CONTENT_CHARS);
          const data = { title: page.title.slice(0, 500), content, contentHash: hash(content), fetchedAt: now };
          await tx.dataSourcePage.upsert({
            where: { dataSourceId_url: { dataSourceId: id, url: page.url } },
            create: { dataSourceId: id, url: page.url, ...data },
            update: data,
          });
        }
        await tx.dataSourcePage.deleteMany({ where: { dataSourceId: id, url: { notIn: pages.map((p) => p.url) } } });
        await tx.dataSource.update({
          where: { id },
          data: { syncStatus: "OK", syncError: null, syncedAt: now, pageCount: pages.length },
        });
      });
      return { success: true, pageCount: pages.length, warnings };
    } catch (error) {
      const message = (error as Error).message || "Falha ao sincronizar";
      await prisma.dataSource.update({ where: { id }, data: { syncStatus: "ERROR", syncError: message.slice(0, 500) } });
      return { success: false, pageCount: 0, warnings, error: message };
    }
  },
};
