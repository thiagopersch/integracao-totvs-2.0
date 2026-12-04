import { z } from "zod";
import { WEEKDAYS } from "@/lib/agenda/recurrence";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WALL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const day = z.string().regex(DAY, "Data inválida");
const id = z.string().trim().min(1).max(1024);
const email = z.string().trim().toLowerCase().email("E-mail inválido").max(254);

export const recurrenceSchema = z.object({
  freq: z.enum(["none", "daily", "weekly", "monthly", "yearly", "custom"]),
  interval: z.number().int().min(1).max(99),
  byDay: z.array(z.enum(WEEKDAYS)).max(7),
  ends: z.enum(["never", "until", "count"]),
  until: z.union([day, z.literal("")]),
  count: z.number().int().min(1).max(730),
});

export const eventFormSchema = z
  .object({
    title: z.string().trim().min(1, "Informe o título").max(1000),
    allDay: z.boolean(),
    start: z.string(),
    end: z.string(),
    location: z.string().trim().max(1000),
    description: z.string().max(8000),
    guests: z.array(email).max(200, "No máximo 200 convidados"),
    meet: z.boolean(),
    recurrence: recurrenceSchema,
  })
  .superRefine((form, ctx) => {
    const shape = form.allDay ? DAY : WALL;
    if (!shape.test(form.start) || !shape.test(form.end)) {
      ctx.addIssue({ code: "custom", path: ["start"], message: "Informe o início e o fim" });
    } else if (form.allDay ? form.end < form.start : form.end <= form.start) {
      ctx.addIssue({ code: "custom", path: ["end"], message: "O fim deve ser depois do início" });
    }
    if (form.recurrence.ends === "until" && form.recurrence.freq !== "none" && !form.recurrence.until) {
      ctx.addIssue({ code: "custom", path: ["recurrence"], message: "Informe até quando repetir" });
    }
  });

const sendUpdates = z.enum(["all", "none"]);
const scope = z.enum(["this", "following", "all"]);
const eventRef = { calendarId: id, eventId: id };

export const createEventSchema = z.object({
  calendarId: id,
  form: eventFormSchema,
  sendUpdates,
  clientId: z.string().max(100).nullable(),
});
export const updateEventSchema = z.object({ ...eventRef, etag: z.string().max(200), scope, form: eventFormSchema, sendUpdates });
export const deleteEventSchema = z.object({ ...eventRef, etag: z.string().max(200), scope, sendUpdates });
export const respondSchema = z.object({
  ...eventRef,
  scope: z.enum(["this", "all"]),
  response: z.enum(["accepted", "declined", "tentative"]),
});
export const linkClientSchema = z.object({ ...eventRef, clientId: z.string().max(100).nullable() });

const MAX_RANGE_DAYS = 62;
const range = { from: day, to: day };
const validRange = ({ from, to }: { from: string; to: string }) =>
  to >= from && Date.parse(to) - Date.parse(from) <= MAX_RANGE_DAYS * 86_400_000;
const RANGE_MESSAGE = `Período inválido (máximo de ${MAX_RANGE_DAYS} dias)`;

export const eventsQuerySchema = z.object({ calendarIds: z.array(id).min(1).max(30), ...range }).refine(validRange, RANGE_MESSAGE);
export const freeBusyQuerySchema = z.object({ emails: z.array(email).min(1).max(100), ...range }).refine(validRange, RANGE_MESSAGE);
export const eventQuerySchema = z.object(eventRef);
export const peopleQuerySchema = z.object({ q: z.string().trim().min(2).max(100) });

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type DeleteEventInput = z.infer<typeof deleteEventSchema>;
export type RespondInput = z.infer<typeof respondSchema>;
export type LinkClientInput = z.infer<typeof linkClientSchema>;
export type EventScope = z.infer<typeof scope>;
