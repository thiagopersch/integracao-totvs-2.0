import { agendaRead } from "@/lib/agenda/server";
import { agendaService } from "@/services/agenda.service";

export async function GET() {
  return agendaRead((_ctx, session) => agendaService.listCalendars(session));
}
