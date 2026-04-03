import type {
  ReadOnlyConnectorSource,
  ReadOnlyConnectorRecord,
} from "./types.js";
import type { ReadOnlyConnectorKind } from "./read-only-connector.js";
import type { ConnectorCredentialStore } from "./connector-auth.js";
import { getGoogleAccessToken } from "./google-auth.js";
import { fetchWithRetry } from "./connector-retry.js";
import { filterAndLimitRecords } from "./types.js";

const CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";

interface CalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  organizer?: { email?: string; displayName?: string };
  attendees?: Array<{
    email?: string;
    displayName?: string;
    responseStatus?: string;
  }>;
  htmlLink?: string;
  created?: string;
  updated?: string;
  status?: string;
}

interface CalendarEventsListResponse {
  items?: CalendarEvent[];
  nextPageToken?: string;
  summary?: string;
}

export class GoogleCalendarConnectorSource
  implements ReadOnlyConnectorSource
{
  constructor(
    private readonly credentialStore: ConnectorCredentialStore,
  ) {}

  async list(
    kind: ReadOnlyConnectorKind,
    options?: { accountId?: string; limit?: number },
  ): Promise<ReadOnlyConnectorRecord[]> {
    if (kind !== "calendar") {
      return [];
    }

    const accountId = options?.accountId ?? "work-calendar-primary";
    const cred = this.credentialStore.get(accountId);
    if (!cred || cred.kind !== "google") {
      return [];
    }

    const limit = options?.limit ?? 20;
    const accessToken = await getGoogleAccessToken(cred.credentials);

    const events = await this.listEvents(accessToken, limit);
    const records = events.map((event) =>
      this.toRecord(event, accountId),
    );

    return filterAndLimitRecords(records, kind, options);
  }

  private async listEvents(
    accessToken: string,
    maxResults: number,
  ): Promise<CalendarEvent[]> {
    const events: CalendarEvent[] = [];
    let pageToken: string | undefined;

    // Fetch upcoming events from now, looking forward 7 days
    const timeMin = new Date().toISOString();
    const timeMax = new Date(
      Date.now() + 7 * 24 * 60 * 60 * 1000,
    ).toISOString();

    while (events.length < maxResults) {
      const params = new URLSearchParams({
        calendarId: "primary",
        timeMin,
        timeMax,
        maxResults: String(
          Math.min(maxResults - events.length, 50),
        ),
        singleEvents: "true",
        orderBy: "startTime",
      });
      if (pageToken) {
        params.set("pageToken", pageToken);
      }

      const response = await fetchWithRetry(
        `${CALENDAR_API_BASE}/calendars/primary/events?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );

      const data =
        (await response.json()) as CalendarEventsListResponse;
      if (data.items) {
        for (const event of data.items) {
          if (event.status === "cancelled") continue;
          events.push(event);
          if (events.length >= maxResults) break;
        }
      }

      pageToken = data.nextPageToken;
      if (!pageToken) break;
    }

    return events;
  }

  private toRecord(
    event: CalendarEvent,
    accountId: string,
  ): ReadOnlyConnectorRecord {
    const startTime =
      event.start?.dateTime ?? event.start?.date ?? "";
    const endTime = event.end?.dateTime ?? event.end?.date ?? "";

    const parts: string[] = [];
    if (startTime && endTime) {
      parts.push(`Time: ${startTime} - ${endTime}`);
    }
    if (event.location) {
      parts.push(`Location: ${event.location}`);
    }
    if (event.organizer?.displayName || event.organizer?.email) {
      parts.push(
        `Organizer: ${event.organizer.displayName ?? event.organizer.email}`,
      );
    }
    if (event.attendees?.length) {
      const attendeeList = event.attendees
        .map(
          (a) =>
            `${a.displayName ?? a.email ?? "unknown"} (${a.responseStatus ?? "unknown"})`,
        )
        .join(", ");
      parts.push(`Attendees: ${attendeeList}`);
    }
    if (event.description) {
      parts.push(`\n${event.description}`);
    }

    const capturedAt =
      event.updated ??
      event.created ??
      startTime ??
      new Date().toISOString();

    return {
      id: event.id,
      kind: "calendar",
      accountId,
      capturedAt: new Date(capturedAt).toISOString(),
      title: event.summary ?? "Untitled Event",
      text: parts.join("\n"),
      sourceRef:
        event.htmlLink ?? `calendar://${accountId}/${event.id}`,
    };
  }
}
