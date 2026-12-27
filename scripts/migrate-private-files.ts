import "dotenv/config";
import { del, put } from "@vercel/blob";
import { prisma } from "../lib/prisma";

/**
 * Moves attachments from the public Blob store to the private one (lib/private-file.ts).
 * Idempotent: only addresses of the public store's `private/` folder are picked up.
 *
 *   npx tsx scripts/migrate-private-files.ts                       # only counts
 *   npx tsx scripts/migrate-private-files.ts --apply               # copies and repoints the rows
 *   npx tsx scripts/migrate-private-files.ts --apply --delete-old  # also deletes the public copies
 *
 * Needs BLOB_PRIVATE_READ_WRITE_TOKEN (and BLOB_READ_WRITE_TOKEN to delete). Back up the database
 * first: --delete-old cannot be undone.
 */

const apply = process.argv.includes("--apply");
const deleteOld = process.argv.includes("--delete-old");
const PUBLIC_FILE = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/(private\/.+)$/i;

async function move(oldUrl: string, repoint: (url: string) => Promise<unknown>) {
  const pathname = decodeURIComponent(PUBLIC_FILE.exec(oldUrl)![1]);
  const response = await fetch(oldUrl, { cache: "no-store" });
  if (!response.ok) throw new Error(`download ${response.status}`);
  const blob = await put(pathname, Buffer.from(await response.arrayBuffer()), {
    access: "private",
    token: process.env.BLOB_PRIVATE_READ_WRITE_TOKEN,
    addRandomSuffix: true,
    contentType: "application/octet-stream",
  });
  await repoint(blob.url);
  if (deleteOld) await del(oldUrl);
}

async function main() {
  if (apply && !process.env.BLOB_PRIVATE_READ_WRITE_TOKEN) throw new Error("Defina BLOB_PRIVATE_READ_WRITE_TOKEN.");
  const where = { contains: ".public.blob.vercel-storage.com/private/" };

  const tables = {
    attachment: (await prisma.attachment.findMany({ where: { url: where }, select: { id: true, url: true } })).map((row) => ({
      url: row.url,
      repoint: (url: string) => prisma.attachment.update({ where: { id: row.id }, data: { url } }),
    })),
    projectTaskAttachment: (await prisma.projectTaskAttachment.findMany({ where: { url: where }, select: { id: true, url: true } })).map((row) => ({
      url: row.url,
      repoint: (url: string) => prisma.projectTaskAttachment.update({ where: { id: row.id }, data: { url } }),
    })),
    clientDocument: (await prisma.clientDocument.findMany({ where: { url: where }, select: { id: true, url: true } })).map((row) => ({
      url: row.url,
      repoint: (url: string) => prisma.clientDocument.update({ where: { id: row.id }, data: { url } }),
    })),
    expense: (await prisma.expense.findMany({ where: { receiptUrl: where }, select: { id: true, receiptUrl: true } })).map((row) => ({
      url: row.receiptUrl!,
      repoint: (url: string) => prisma.expense.update({ where: { id: row.id }, data: { receiptUrl: url } }),
    })),
  };

  let failed = 0;
  for (const [table, rows] of Object.entries(tables)) {
    const files = rows.filter((row) => PUBLIC_FILE.test(row.url));
    console.log(`${table}: ${files.length} arquivo(s) na store pública`);
    if (!apply) continue;
    for (const file of files) {
      await move(file.url, file.repoint).catch((error) => {
        failed++;
        console.error(`${table}: falhou um arquivo (${(error as Error).message})`);
      });
    }
  }
  if (!apply) console.log("Nada foi alterado. Use --apply para migrar.");
  if (failed) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
