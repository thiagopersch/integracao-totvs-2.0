import { agendaQuery } from "@/lib/agenda/server";
import { eventQuerySchema } from "@/schemas/agenda.schema";
import { agendaService } from "@/services/agenda.service";

export async function POST(request: Request) {
  return agendaQuery(request, eventQuerySchema, ({ calendarId, eventId }, ctx, session) =>
    agendaService.getDetail(ctx, session, calendarId, eventId)
  );
}
