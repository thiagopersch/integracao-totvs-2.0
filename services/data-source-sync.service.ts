import { prisma } from "@/lib/prisma";
import { BlockedDownloadError, fetchDocPage } from "@/lib/data-sources/fetch-docs";
import { extractPage } from "@/lib/data-sources/extract";
import { pickChildLinks } from "@/lib/data-sources/children";
import { storeDataSourcePages } from "@/services/data-source-content.service";
import { dataSourceDocumentService } from "@/services/data-source-document.service";

const DELAY_BETWEEN_PAGES_MS = 400;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface SyncResult {
  success: boolean;
  pageCount: number;
  warnings: string[];
  error?: string;
  /** The site refuses downloads, so the assistant will search it on the web. */
  web?: boolean;
}

/**
 * Downloads a data source's page (and, when enabled, its child pages — one level, same origin and
 * path prefix) and stores the extracted text as the snapshot the AI draws on. The root page must
 * succeed; a failing child only adds a warning. Pages that disappeared are removed. A site that
 * refuses the root page is marked `WEB` (searched at question time), keeping any stored text.
 */
export const dataSourceSyncService = {
  async sync(organizationId: string, id: string): Promise<SyncResult> {
    const source = await prisma.dataSource.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!source) return { success: false, pageCount: 0, warnings: [], error: "Fonte de dados não encontrada" };
    // A document written in the app has nothing to download: transcribe its new images and re-index.
    if (source.origin === "DOCUMENT") return dataSourceDocumentService.index(organizationId, id);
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

      await storeDataSourcePages(id, pages);
      return { success: true, pageCount: pages.length, warnings };
    } catch (error) {
      if (error instanceof BlockedDownloadError) {
        await prisma.dataSource.update({
          where: { id },
          data: { origin: "LINK", syncStatus: "WEB", syncError: null, syncedAt: new Date() },
        });
        return { success: true, web: true, pageCount: source.pageCount, warnings };
      }
      const message = (error as Error).message || "Falha ao sincronizar";
      await prisma.dataSource.update({ where: { id }, data: { syncStatus: "ERROR", syncError: message.slice(0, 500) } });
      return { success: false, pageCount: 0, warnings, error: message };
    }
  },
};
