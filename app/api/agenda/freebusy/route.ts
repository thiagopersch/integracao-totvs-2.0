import { agendaQuery } from "@/lib/agenda/server";
import { addDays, dayStart } from "@/lib/agenda/dates";
import { freeBusyQuerySchema } from "@/schemas/agenda.schema";

export async function POST(request: Request) {
  return agendaQuery(request, freeBusyQuerySchema, ({ emails, from, to }, _ctx, session) =>
    session.gateway.freeBusy(emails, dayStart(from).toISOString(), dayStart(addDays(to, 1)).toISOString())
  );
}
