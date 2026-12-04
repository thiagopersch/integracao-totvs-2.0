/**
 * The slice of the Google Calendar v3 / People API resources the Agenda reads and writes, plus the
 * gateway interface implemented by rest.ts (real Google) and fake.ts (development and tests).
 */

export type GDateTime = { date?: string; dateTime?: string; timeZone?: string };

export type ResponseStatus = "needsAction" | "accepted" | "declined" | "tentative";

export type GAttendee = {
  email: string;
  displayName?: string;
  responseStatus?: ResponseStatus;
  optional?: boolean;
  organizer?: boolean;
  self?: boolean;
  resource?: boolean;
  comment?: string;
};

export type GEvent = {
  id: string;
  etag?: string;
  status?: "confirmed" | "tentative" | "cancelled";
  summary?: string;
  description?: string;
  location?: string;
  start?: GDateTime;
  end?: GDateTime;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: GDateTime;
  iCalUID?: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: Record<string, unknown> & { createRequest?: unknown };
  attendees?: GAttendee[];
  attendeesOmitted?: boolean;
  organizer?: { email?: string; displayName?: string; self?: boolean };
  creator?: { email?: string; self?: boolean };
  colorId?: string;
  eventType?: "default" | "outOfOffice" | "focusTime" | "workingLocation" | "birthday" | "fromGmail";
  visibility?: string;
  transparency?: "opaque" | "transparent";
  guestsCanModify?: boolean;
  guestsCanInviteOthers?: boolean;
  guestsCanSeeOtherGuests?: boolean;
  attachments?: { title?: string; fileUrl: string; mimeType?: string; iconLink?: string; fileId?: string }[];
  reminders?: Record<string, unknown>;
};

/** Body of insert/patch: any writable event field (`null` clears it in a patch). */
export type GEventWrite = { [K in keyof GEvent]?: GEvent[K] | null };

export type GCalendar = {
  id: string;
  summary?: string;
  summaryOverride?: string;
  primary?: boolean;
  selected?: boolean;
  backgroundColor?: string;
  accessRole?: "freeBusyReader" | "reader" | "writer" | "owner";
  timeZone?: string;
};

export type ListEventsQuery = {
  timeMin?: string;
  timeMax?: string;
  iCalUID?: string;
  /** true = recurring series expanded into occurrences. */
  singleEvents?: boolean;
  showDeleted?: boolean;
  /** Stops after this many results (otherwise every page is read). */
  maxResults?: number;
};

export type SendUpdates = "all" | "externalOnly" | "none";

export type BusyPeriod = { start: string; end: string };
export type FreeBusyCalendar = { busy: BusyPeriod[]; error?: string };

export type Person = { email: string; name?: string };

export interface CalendarGateway {
  listCalendars(): Promise<GCalendar[]>;
  listEvents(calendarId: string, query: ListEventsQuery): Promise<GEvent[]>;
  getEvent(calendarId: string, eventId: string): Promise<GEvent>;
  listInstances(calendarId: string, eventId: string, query?: { showDeleted?: boolean }): Promise<GEvent[]>;
  insertEvent(calendarId: string, body: GEventWrite, options: { sendUpdates: SendUpdates }): Promise<GEvent>;
  patchEvent(calendarId: string, eventId: string, body: GEventWrite, options: { sendUpdates: SendUpdates; etag?: string }): Promise<GEvent>;
  deleteEvent(calendarId: string, eventId: string, options: { sendUpdates: SendUpdates; etag?: string }): Promise<void>;
  freeBusy(emails: string[], timeMin: string, timeMax: string): Promise<Record<string, FreeBusyCalendar>>;
  searchPeople(query: string): Promise<Person[]>;
}

export type CalendarErrorCode =
  | "REAUTH"
  | "NOT_CONNECTED"
  | "NOT_CONFIGURED"
  | "CONFLICT"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "RATE_LIMIT"
  | "UNKNOWN";

export class GoogleCalendarError extends Error {
  constructor(
    message: string,
    readonly code: CalendarErrorCode = "UNKNOWN",
    readonly status?: number
  ) {
    super(message);
    this.name = "GoogleCalendarError";
  }
}
