import { agendaQuery } from "@/lib/agenda/server";
import { eventsQuerySchema } from "@/schemas/agenda.schema";
import { agendaService } from "@/services/agenda.service";

export async function POST(request: Request) {
  return agendaQuery(request, eventsQuerySchema, ({ calendarIds, from, to }, _ctx, session) =>
    agendaService.listEvents(session, calendarIds, from, to)
  );
}
