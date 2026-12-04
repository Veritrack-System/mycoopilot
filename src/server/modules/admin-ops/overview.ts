import { and, asc, eq, gte, lt, sql } from "drizzle-orm";

import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { analyticsProperties, bookings, calendarConnections, contacts, schedules } from "../../db/schema";
import { getSummary } from "../analytics/metrics";
import { addDays, dateKey, localParts, zonedLocalToUtc } from "../scheduling/time";

async function hostZone(orgId: string) {
  const [row] = await getDb()
    .select({ timezone: schedules.timezone })
    .from(schedules)
    .where(eq(schedules.orgId, orgId))
    .limit(1);
  return row?.timezone ?? "Europe/London";
}

function mondayKey(now: Date, zone: string) {
  const key = dateKey(localParts(now, zone));
  const noon = zonedLocalToUtc(key, "12:00", zone);
  const name = noon ? new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short" }).format(noon) : "Mon";
  const iso: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return addDays(key, 1 - (iso[name] ?? 1));
}

export async function getOverview(actor: Actor, now = new Date()) {
  const canBookings = actor.permissions.has("bookings.read");
  const canAnalytics = actor.permissions.has("analytics.read");
  const canIntegrations = actor.permissions.has("integrations.read");
  const zone = await hostZone(actor.orgId);
  const db = getDb();

  const upcoming = canBookings
    ? await (async () => {
        const where = and(
          eq(bookings.orgId, actor.orgId),
          sql`${bookings.status} in ('pending_sync','confirmed','reschedule_sync','needs_review')`,
          gte(bookings.startAt, now),
        );
        const [counted] = await db
          .select({ total: sql<number>`count(*)::int` })
          .from(bookings)
          .where(where);
        const rows = await db
          .select({
            id: bookings.id,
            reference: bookings.reference,
            status: bookings.status,
            startAt: bookings.startAt,
            attendeeName: contacts.name,
            company: contacts.company,
          })
          .from(bookings)
          .innerJoin(contacts, eq(contacts.id, bookings.contactId))
          .where(where)
          .orderBy(asc(bookings.startAt))
          .limit(5);
        return {
          total: counted?.total ?? 0,
          rows: rows.map((row) => ({ ...row, startAt: row.startAt.toISOString(), hostTimezone: zone })),
        };
      })()
    : null;

  const week = canBookings
    ? await (async () => {
        const startKey = mondayKey(now, zone);
        const start = zonedLocalToUtc(startKey, "00:00", zone);
        const end = zonedLocalToUtc(addDays(startKey, 7), "00:00", zone);
        if (!start || !end) return { booked: 0, cancelled: 0, noShow: 0 };
        const [row] = await db
          .select({
            booked: sql<number>`count(*) filter (where ${bookings.status} in ('pending_sync','confirmed','reschedule_sync','needs_review','completed'))::int`,
            cancelled: sql<number>`count(*) filter (where ${bookings.status} = 'cancelled')::int`,
            noShow: sql<number>`count(*) filter (where ${bookings.status} = 'no_show')::int`,
          })
          .from(bookings)
          .where(and(eq(bookings.orgId, actor.orgId), gte(bookings.startAt, start), lt(bookings.startAt, end)));
        return { booked: row?.booked ?? 0, cancelled: row?.cancelled ?? 0, noShow: row?.noShow ?? 0 };
      })()
    : null;

  const needsReview = canBookings
    ? await (async () => {
        const [row] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(bookings)
          .where(and(eq(bookings.orgId, actor.orgId), eq(bookings.status, "needs_review")));
        return { count: row?.count ?? 0 };
      })()
    : null;

  const traffic = canAnalytics
    ? await (async () => {
        const [property] = await db
          .select({ id: analyticsProperties.id, timezone: analyticsProperties.reportingTimezone })
          .from(analyticsProperties)
          .where(eq(analyticsProperties.orgId, actor.orgId))
          .limit(1);
        if (!property) return { visitors: 0, bookings: 0, rate: 0 };
        const today = dateKey(localParts(now, property.timezone));
        const summary = await getSummary({
          propertyId: property.id,
          timezone: property.timezone,
          range: { from: addDays(today, -6), to: today },
          filters: {},
        });
        return { visitors: summary.visitors, bookings: summary.conversions, rate: summary.conversionRate };
      })()
    : null;

  const calendar = canIntegrations
    ? await (async () => {
        const rows = await db
          .select({ status: calendarConnections.status, email: calendarConnections.googleEmail })
          .from(calendarConnections)
          .where(eq(calendarConnections.orgId, actor.orgId));
        const connected = rows.find((row) => row.status === "connected");
        if (connected) return { status: "connected" as const, email: connected.email };
        const reconnect = rows.find((row) => row.status === "reconnect_required");
        if (reconnect) return { status: "reconnect_required" as const, email: reconnect.email };
        return { status: "not_connected" as const, email: null };
      })()
    : null;

  return { upcoming, week, needsReview, traffic, calendar, hostTimezone: zone };
}
