import { NextResponse } from "next/server";
import { isCronTask, runCronTask, runMinuteTasks, TICK } from "@/lib/jobs/cron";
import { hasValidCronSecret, verifyQstashRequest } from "@/lib/jobs/verify";

// Without QStash the queued jobs run in this same invocation (after()), so it gets as long as /api/jobs.
export const maxDuration = 800;

/**
 * Periodic task trigger: `POST /api/cron/{backup|project-deadline|project-risks|demand-report|sheet-sync}` from a
 * QStash schedule (signed), or `GET`/`POST` with `Authorization: Bearer $CRON_SECRET` (Vercel Cron,
 * manual runs). `/api/cron/tick` runs every task due each minute at once. The tick only enqueues the due work — the jobs themselves run in /api/jobs/*.
 */
async function handle(request: Request, ctx: { params: Promise<{ task: string }> }) {
  const { task } = await ctx.params;
  const body = request.method === "POST" ? await request.text() : "";
  const authorized = hasValidCronSecret(request) || (request.method === "POST" && (await verifyQstashRequest(request, body)));
  if (!authorized) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  if (task === TICK) {
    const { result, failed } = await runMinuteTasks();
    return NextResponse.json({ task, result }, { status: failed ? 500 : 200 });
  }
  if (!isCronTask(task)) return NextResponse.json({ error: `Tarefa desconhecida: ${task}` }, { status: 404 });
  try {
    return NextResponse.json({ task, result: await runCronTask(task) });
  } catch (error) {
    return NextResponse.json({ task, error: (error as Error).message }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
