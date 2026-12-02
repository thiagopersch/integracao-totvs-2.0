import "dotenv/config";
import { prisma } from "../lib/prisma";

/**
 * Fills `soap_logs.client_id` / `tbc_id` on rows written before those columns existed, from the TBC
 * sharing the log's link (same organization). Only touches rows where `client_id IS NULL`, in small
 * batches so no long lock is held; safe to stop and re-run. Never deletes or overwrites anything.
 *
 * Usage: npx tsx scripts/backfill-soap-log-context.ts [batchSize=2000]
 */
async function main() {
  const batchSize = Number(process.argv[2]) || 2000;
  let total = 0;
  for (;;) {
    const updated = await prisma.$executeRaw`
      UPDATE soap_logs sl SET client_id = t.client_id, tbc_id = t.id
      FROM tbcs t
      WHERE sl.id IN (
        SELECT s.id FROM soap_logs s
        JOIN tbcs t2 ON t2.link = s.dataserver AND t2.organization_id = s.organization_id
        WHERE s.client_id IS NULL
        LIMIT ${batchSize}
      )
      AND t.link = sl.dataserver AND t.organization_id = sl.organization_id`;
    total += updated;
    console.log(`+${updated} (total ${total})`);
    if (updated === 0) break;
  }
  await prisma.$disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
