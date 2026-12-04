import type { NextRequest } from "next/server";
import { agendaRead } from "@/lib/agenda/server";
import { agendaService } from "@/services/agenda.service";

export async function GET(request: NextRequest, context: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await context.params;
  const cursor = request.nextUrl.searchParams.get("cursor") ?? undefined;
  return agendaRead((ctx, session) => agendaService.clientMeetings(ctx, session, clientId, cursor));
}
