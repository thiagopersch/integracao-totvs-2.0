import { createHash } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { prepareUpload } from "@/lib/upload";
import { describeImage } from "@/lib/ai/vision";
import {
  EMPTY_DOCUMENT,
  MAX_IMAGE_BYTES,
  documentImageIds,
  documentPath,
  imagePath,
  sanitizeDocument,
  type DocNode,
} from "@/lib/data-sources/document";
import { documentToText } from "@/lib/data-sources/document-text";
import { storeDataSourcePages } from "@/services/data-source-content.service";
import { aiSettingsService } from "@/services/ai-settings.service";
import { getInstructionSet } from "@/queries/ai-instructions";
import type { SyncResult } from "@/services/data-source-sync.service";

/** Images no longer placed in the document are kept this long, so undoing a removal still works. */
const ORPHAN_IMAGE_TTL_MS = 24 * 60 * 60 * 1000;
const FORMATS: Record<string, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
const CONFLICT = "O documento foi alterado por outra pessoa. Copie o que você escreveu e recarregue a página.";

async function findSource(organizationId: string, id: string) {
  const source = await prisma.dataSource.findFirst({
    where: { id, organizationId, deletedAt: null, origin: "DOCUMENT" },
    select: { id: true, title: true, category: { select: { name: true } } },
  });
  if (!source) throw new Error("Documento não encontrado");
  return source;
}

async function readContent(dataSourceId: string) {
  const row = await prisma.dataSourceDocument.findUnique({ where: { dataSourceId }, omit: { content: false } });
  return { content: (row?.content as unknown as DocNode) ?? EMPTY_DOCUMENT, version: row?.version ?? 0, updatedAt: row?.updatedAt ?? null };
}

async function readDescriptions(dataSourceId: string, ids: string[]) {
  const images = await prisma.dataSourceImage.findMany({
    where: { dataSourceId, id: { in: ids } },
    select: { id: true, description: true },
  });
  return images;
}

/**
 * Writes the document's text as the source's only page — what the assistant searches. Images still
 * waiting for transcription leave the source PENDING (ERROR when the transcription failed).
 */
async function reindex(dataSourceId: string, title: string, content: DocNode, error?: string) {
  const ids = documentImageIds(content, dataSourceId);
  const images = await readDescriptions(dataSourceId, ids);
  const descriptions = new Map(images.flatMap((i) => (i.description ? [[i.id, i.description] as const] : [])));
  const pendingImages = ids.length - descriptions.size;
  const text = documentToText(content, dataSourceId, descriptions);
  await storeDataSourcePages(dataSourceId, text ? [{ url: documentPath(dataSourceId), title, text }] : [], {
    origin: "DOCUMENT",
    syncStatus: error ? "ERROR" : pendingImages || !text ? "PENDING" : "OK",
    syncError: error?.slice(0, 500) ?? null,
  });
  return { pendingImages, pageCount: text ? 1 : 0 };
}

export const dataSourceDocumentService = {
  async get(organizationId: string, id: string) {
    const source = await findSource(organizationId, id);
    return { id: source.id, title: source.title, category: source.category.name, ...(await readContent(id)) };
  },

  /** `version` is the one the editor loaded (0 = never saved); a newer one in the database wins. */
  async save(organizationId: string, userId: string, id: string, input: unknown, version: number) {
    const source = await findSource(organizationId, id);
    const content = sanitizeDocument(input, id);
    const ids = documentImageIds(content, id);
    const found = await readDescriptions(id, ids);
    if (found.length !== ids.length) throw new Error("Uma das imagens do documento não existe mais. Anexe-a novamente.");

    const data = { content: content as object, updatedById: userId };
    if (version === 0) {
      if (await prisma.dataSourceDocument.findUnique({ where: { dataSourceId: id }, select: { id: true } })) throw new Error(CONFLICT);
      await prisma.dataSourceDocument.create({ data: { dataSourceId: id, ...data } });
    } else {
      const { count } = await prisma.dataSourceDocument.updateMany({
        where: { dataSourceId: id, version },
        data: { ...data, version: version + 1 },
      });
      if (!count) throw new Error(CONFLICT);
    }

    await prisma.dataSourceImage.deleteMany({
      where: { dataSourceId: id, id: { notIn: ids }, createdAt: { lt: new Date(Date.now() - ORPHAN_IMAGE_TTL_MS) } },
    });
    const { pendingImages } = await reindex(id, source.title, content);
    return { version: version + 1, pendingImages };
  },

  async addImage(organizationId: string, id: string, file: File) {
    await findSource(organizationId, id);
    if (file.size > MAX_IMAGE_BYTES) throw new Error(`Imagem maior que ${MAX_IMAGE_BYTES / (1024 * 1024)}MB`);
    const input = Buffer.from(await file.arrayBuffer());
    // The real format, from the bytes: the declared type and the file name are not trusted.
    const format = await sharp(input).metadata().then((m) => m.format, () => undefined);
    const mimeType = format ? FORMATS[format] : undefined;
    if (!mimeType) throw new Error("Envie uma imagem PNG, JPEG, WEBP ou GIF");

    const prepared = await prepareUpload(input, mimeType);
    const hash = createHash("sha256").update(prepared.body).digest("hex");
    const image = await prisma.dataSourceImage.upsert({
      where: { dataSourceId_hash: { dataSourceId: id, hash } },
      create: { dataSourceId: id, hash, mimeType: prepared.contentType, data: new Uint8Array(prepared.body) },
      // Re-attaching restarts the orphan clock.
      update: { createdAt: new Date() },
      select: { id: true },
    });
    return { id: image.id, src: imagePath(id, image.id) };
  },

  async getImage(organizationId: string, id: string, imageId: string) {
    return prisma.dataSourceImage.findFirst({
      where: { id: imageId, dataSourceId: id, dataSource: { organizationId, deletedAt: null } },
      select: { data: true, mimeType: true },
    });
  },

  /** Transcribes, one at a time, the images that have no description yet, then re-indexes. */
  async index(organizationId: string, id: string): Promise<SyncResult> {
    const source = await findSource(organizationId, id);
    const { content } = await readContent(id);
    const pending = await prisma.dataSourceImage.findMany({
      where: { dataSourceId: id, id: { in: documentImageIds(content, id) }, description: null },
      select: { id: true },
    });

    let failure: string | undefined;
    if (pending.length) {
      try {
        const config = await aiSettingsService.getClientConfig(organizationId);
        if (!config) throw new Error("O Assistente IA não está configurado: as imagens não foram transcritas (Configurações > Assistente IA).");
        const instructions = await getInstructionSet(organizationId);
        const prompt = [instructions.text("data_sources.image_description"), instructions.custom("DOCUMENT_IMAGES")].filter(Boolean).join("\n\n");
        for (const { id: imageId } of pending) {
          const image = await prisma.dataSourceImage.findUniqueOrThrow({
            where: { id: imageId },
            select: { data: true, mimeType: true },
          });
          const description = await describeImage(config, Buffer.from(image.data), image.mimeType, prompt, `Documento: ${source.title}`);
          await prisma.dataSourceImage.update({ where: { id: imageId }, data: { description: description || "(sem conteúdo legível)" } });
        }
      } catch (error) {
        failure = (error as Error).message || "Falha ao transcrever as imagens";
      }
    }

    // The document may have been saved again while the images were being read.
    const latest = await readContent(id);
    const { pageCount } = await reindex(id, source.title, latest.content, failure);
    return failure ? { success: false, pageCount, warnings: [], error: failure } : { success: true, pageCount, warnings: [] };
  },
};
