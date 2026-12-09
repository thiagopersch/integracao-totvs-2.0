import "dotenv/config"
import type { RubeusLogRow } from "../lib/rubeus-logs/types"
import { errorFingerprint, errorTitle } from "../lib/rubeus-logs/fingerprint"
import { prisma } from "../lib/prisma"

/**
 * Regroups the stored Rubeus errors with the current fingerprint (lib/rubeus-logs/fingerprint.ts), which keeps the
 * TOTVS Query code (`1-S-RB.PS.IM.01`) instead of masking its digits as `{n}`.
 *
 * Per group, each log gets its new fingerprint:
 *  - one new fingerprint, no group holds it yet -> the group is renamed in place (status and events are kept);
 *  - one new fingerprint already held by another group -> the logs move there;
 *  - several -> the largest keeps the original group (renamed); each other gets its own group, born with the
 *    original status and an event saying where it came from.
 * A group left without logs is deleted (its events go with it). Nothing else is touched.
 *
 * Dry run by default: it only prints what would change. Re-running is safe; already regrouped data is skipped.
 *
 * Usage: npx tsx scripts/regroup-rubeus-errors.ts [--apply] [--client=<clientId>]
 */
const apply = process.argv.includes("--apply")
const clientFilter = process.argv.find((arg) => arg.startsWith("--client="))?.slice("--client=".length)
const LOG_BATCH = 2000
const MOVE_CHUNK = 5000

type Bucket = { title: string; categoriesTitle: string | null; ids: string[]; first: Date; last: Date }

async function bucketsOf(groupId: string) {
  const buckets = new Map<string, Bucket>()
  let cursor: string | undefined
  for (;;) {
    const logs = await prisma.rubeusLog.findMany({
      where: { errorGroupId: groupId },
      select: { id: true, row: true, createdAtRubeus: true, createdAt: true },
      orderBy: { id: "asc" },
      take: LOG_BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })
    if (!logs.length) return buckets
    cursor = logs[logs.length - 1].id
    for (const log of logs) {
      const row = log.row as unknown as RubeusLogRow
      const at = log.createdAtRubeus ?? log.createdAt
      const fingerprint = errorFingerprint(row)
      const bucket = buckets.get(fingerprint)
      if (!bucket) {
        buckets.set(fingerprint, {
          title: errorTitle(row),
          categoriesTitle: row.categories_title,
          ids: [log.id],
          first: at,
          last: at,
        })
      } else {
        bucket.ids.push(log.id)
        if (at < bucket.first) bucket.first = at
        if (at > bucket.last) bucket.last = at
      }
    }
  }
}

async function moveLogs(ids: string[], groupId: string) {
  for (let i = 0; i < ids.length; i += MOVE_CHUNK) {
    await prisma.rubeusLog.updateMany({
      where: { id: { in: ids.slice(i, i + MOVE_CHUNK) } },
      data: { errorGroupId: groupId },
    })
  }
}

async function regroup(group: {
  id: string
  organizationId: string
  clientId: string
  fingerprint: string
  title: string
  status: "NEW" | "ANALYSING" | "RESOLVED" | "IGNORED"
  resolvedAt: Date | null
}) {
  const buckets = await bucketsOf(group.id)
  if (!buckets.size) return false
  if (buckets.size === 1 && buckets.has(group.fingerprint)) return false

  const ordered = [...buckets].sort((a, b) => b[1].ids.length - a[1].ids.length)
  console.log(`group ${group.id} "${group.title}" (${group.clientId}) -> ${ordered.length} group(s)`)
  for (const [, bucket] of ordered) console.log(`   ${bucket.ids.length} log(s): ${bucket.title}`)
  if (!apply) return true

  let originalKept = false
  for (const [fingerprint, bucket] of ordered) {
    const existing = await prisma.rubeusErrorGroup.findUnique({
      where: { clientId_fingerprint: { clientId: group.clientId, fingerprint } },
    })
    if (existing && existing.id === group.id) {
      originalKept = true
      await prisma.rubeusErrorGroup.update({
        where: { id: group.id },
        data: {
          title: bucket.title,
          categoriesTitle: bucket.categoriesTitle,
          firstSeenAt: bucket.first,
          lastSeenAt: bucket.last,
        },
      })
    } else if (existing) {
      await prisma.rubeusErrorGroup.update({
        where: { id: existing.id },
        data: {
          firstSeenAt: bucket.first < existing.firstSeenAt ? bucket.first : existing.firstSeenAt,
          lastSeenAt: bucket.last > existing.lastSeenAt ? bucket.last : existing.lastSeenAt,
        },
      })
      await moveLogs(bucket.ids, existing.id)
    } else if (!originalKept) {
      originalKept = true
      await prisma.rubeusErrorGroup.update({
        where: { id: group.id },
        data: {
          fingerprint,
          title: bucket.title,
          categoriesTitle: bucket.categoriesTitle,
          firstSeenAt: bucket.first,
          lastSeenAt: bucket.last,
        },
      })
    } else {
      const created = await prisma.rubeusErrorGroup.create({
        data: {
          organizationId: group.organizationId,
          clientId: group.clientId,
          fingerprint,
          title: bucket.title,
          categoriesTitle: bucket.categoriesTitle,
          status: group.status,
          resolvedAt: group.resolvedAt,
          firstSeenAt: bucket.first,
          lastSeenAt: bucket.last,
          events: {
            create: {
              fromStatus: null,
              toStatus: group.status,
              note: `Reagrupado por código da consulta (origem: ${group.title})`,
            },
          },
        },
      })
      await moveLogs(bucket.ids, created.id)
    }
  }
  if (!originalKept) {
    const left = await prisma.rubeusLog.count({ where: { errorGroupId: group.id } })
    if (left === 0) await prisma.rubeusErrorGroup.delete({ where: { id: group.id } })
  }
  return true
}

async function main() {
  console.log(apply ? "APPLY: changing data" : "DRY RUN: nothing is changed (use --apply)")
  let cursor: string | undefined
  let scanned = 0
  let changed = 0
  for (;;) {
    const groups = await prisma.rubeusErrorGroup.findMany({
      where: clientFilter ? { clientId: clientFilter } : {},
      select: {
        id: true,
        organizationId: true,
        clientId: true,
        fingerprint: true,
        title: true,
        status: true,
        resolvedAt: true,
      },
      orderBy: { id: "asc" },
      take: 200,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    })
    if (!groups.length) break
    cursor = groups[groups.length - 1].id
    for (const group of groups) {
      scanned++
      if (await regroup(group)) changed++
    }
  }
  console.log(`${scanned} group(s) checked, ${changed} ${apply ? "regrouped" : "would change"}`)
  await prisma.$disconnect()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
