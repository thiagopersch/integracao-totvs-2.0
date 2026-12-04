import { agendaQuery } from "@/lib/agenda/server";
import { peopleQuerySchema } from "@/schemas/agenda.schema";
import { agendaService } from "@/services/agenda.service";

export async function POST(request: Request) {
  return agendaQuery(request, peopleQuerySchema, ({ q }, ctx, session) => agendaService.searchPeople(ctx, session, q));
}
