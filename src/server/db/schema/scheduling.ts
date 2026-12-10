import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { memberships, organisations } from "./identity";
import { bytea, tstzrange } from "./columns";

export type IntakeQuestion = {
  id: string;
  label: string;
  type: "text" | "textarea" | "select" | "checkbox";
  required: boolean;
  options?: string[];
  maxLength?: number;
};

/** One person the Meet record saw in the call. */
export type AttendanceParticipant = {
  name: string;
  role: "host" | "guest";
  /** signed_in: a Google account; anonymous: joined from the link; phone: dialled in. */
  kind: "signed_in" | "anonymous" | "phone";
  firstJoin: string;
  lastLeave: string | null;
};

/** The after-call check, stored on the booking (ISO strings). */
export type Attendance = {
  checkedAt: string;
  /** How many times the check looked; the no-record verdict waits for a later look. */
  checks: number;
  /** found: a Meet record exists. missing: none yet. unreadable: Google refused or failed. */
  record: "found" | "missing" | "unreadable";
  startedAt: string | null;
  endedAt: string | null;
  participants: AttendanceParticipant[];
  verdict: "completed" | "no_show" | "needs_review" | "waiting";
  reason: string;
};

export const BOOKING_STATUSES = [
  "pending_sync",
  "confirmed",
  "reschedule_sync",
  "needs_review",
  "failed",
  "cancelled",
  "completed",
  "no_show",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const schedules = pgTable("schedules", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  timezone: text("timezone").notNull(),
});

export const scheduleRules = pgTable("schedule_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  scheduleId: uuid("schedule_id")
    .notNull()
    .references(() => schedules.id, { onDelete: "cascade" }),
  weekday: integer("weekday").notNull(),
  startLocal: time("start_local").notNull(),
  endLocal: time("end_local").notNull(),
});

export const scheduleOverrides = pgTable(
  "schedule_overrides",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    kind: text("kind").notNull(),
    windows: jsonb("windows").$type<{ start: string; end: string }[]>(),
    note: text("note"),
  },
  (table) => [uniqueIndex("schedule_overrides_day_idx").on(table.scheduleId, table.date)],
);

export const eventTypes = pgTable(
  "event_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    durationMin: integer("duration_min").notNull(),
    slotStepMin: integer("slot_step_min").notNull(),
    bufferBeforeMin: integer("buffer_before_min").notNull().default(0),
    bufferAfterMin: integer("buffer_after_min").notNull().default(0),
    minNoticeMin: integer("min_notice_min").notNull(),
    horizonDays: integer("horizon_days").notNull(),
    dailyCap: integer("daily_cap"),
    cancelCutoffMin: integer("cancel_cutoff_min").notNull(),
    rescheduleCutoffMin: integer("reschedule_cutoff_min").notNull(),
    reminderOffsetsMin: integer("reminder_offsets_min").array().notNull(),
    intakeQuestions: jsonb("intake_questions").$type<IntakeQuestion[]>().notNull(),
    locationType: text("location_type").notNull().default("google_meet"),
    hostMembershipId: uuid("host_membership_id")
      .notNull()
      .references(() => memberships.id),
    scheduleId: uuid("schedule_id")
      .notNull()
      .references(() => schedules.id),
    active: boolean("active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("event_types_org_slug_idx").on(table.orgId, table.slug)],
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    emailNormalized: text("email_normalized").notNull(),
    name: text("name").notNull(),
    company: text("company"),
    role: text("role"),
    teamSize: text("team_size"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("contacts_org_email_idx").on(table.orgId, table.emailNormalized)],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id),
    reference: text("reference").notNull(),
    eventTypeId: uuid("event_type_id")
      .notNull()
      .references(() => eventTypes.id),
    hostMembershipId: uuid("host_membership_id")
      .notNull()
      .references(() => memberships.id),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id),
    startAt: timestamp("start_at", { withTimezone: true, mode: "date" }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true, mode: "date" }).notNull(),
    blockRange: tstzrange("block_range").notNull(),
    active: boolean("active").notNull().default(false),
    status: text("status").notNull(),
    version: integer("version").notNull().default(1),
    attendeeTimezone: text("attendee_timezone").notNull(),
    answers: jsonb("answers").$type<Record<string, string | boolean>>().notNull().default({}),
    googleEventId: text("google_event_id").notNull(),
    googleCalendarId: text("google_calendar_id"),
    meetUrl: text("meet_url"),
    idempotencyKey: text("idempotency_key").notNull(),
    /** The guest's answer to the Google invite: needsAction, accepted, tentative or declined. */
    attendeeResponse: text("attendee_response"),
    attendeeResponseAt: timestamp("attendee_response_at", { withTimezone: true, mode: "date" }),
    /** What the Meet record showed after the call (see scheduling/attendance.ts). */
    attendance: jsonb("attendance").$type<Attendance>(),
    cancelReason: text("cancel_reason"),
    cancelledBy: text("cancelled_by"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true, mode: "date" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("bookings_idempotency_idx").on(table.orgId, table.idempotencyKey),
    uniqueIndex("bookings_google_event_idx").on(table.googleEventId),
    index("bookings_org_start_idx").on(table.orgId, table.startAt),
    check(
      "bookings_status_chk",
      sql`status IN ('pending_sync','confirmed','reschedule_sync','needs_review','failed','cancelled','completed','no_show')`,
    ),
  ],
);

export const bookingTokens = pgTable("booking_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id")
    .notNull()
    .references(() => bookings.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull().default("manage"),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const bookingEvents = pgTable("booking_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  bookingId: uuid("booking_id")
    .notNull()
    .references(() => bookings.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  fromStatus: text("from_status"),
  toStatus: text("to_status"),
  data: jsonb("data").$type<Record<string, unknown>>(),
  actorType: text("actor_type").notNull(),
  actorMembershipId: uuid("actor_membership_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const calendarConnections = pgTable(
  "calendar_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("google"),
    googleSub: text("google_sub").notNull(),
    googleEmail: text("google_email").notNull(),
    scopes: text("scopes").array().notNull(),
    refreshTokenCt: bytea("refresh_token_ct").notNull(),
    refreshTokenIv: bytea("refresh_token_iv").notNull(),
    keyVersion: integer("key_version").notNull(),
    accessTokenCt: text("access_token_ct"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
      mode: "date",
    }),
    status: text("status").notNull().default("connected"),
    syncToken: text("sync_token"),
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true, mode: "date" }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("calendar_connections_member_idx").on(
      table.orgId,
      table.membershipId,
      table.provider,
    ),
  ],
);

export const calendarSelections = pgTable("calendar_selections", {
  id: uuid("id").primaryKey().defaultRandom(),
  connectionId: uuid("connection_id")
    .notNull()
    .references(() => calendarConnections.id, { onDelete: "cascade" }),
  calendarId: text("calendar_id").notNull(),
  summary: text("summary").notNull(),
  checkConflicts: boolean("check_conflicts").notNull().default(true),
  isWriteTarget: boolean("is_write_target").notNull().default(false),
});
