import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { bytea } from "./columns";
import { organisations } from "./identity";

export const analyticsProperties = pgTable("analytics_properties", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "cascade" }),
  publicKey: text("public_key").notNull().unique(),
  name: text("name").notNull(),
  canonicalHost: text("canonical_host").notNull(),
  allowedHosts: text("allowed_hosts").array().notNull(),
  reportingTimezone: text("reporting_timezone").notNull().default("Europe/London"),
  trackingEnabled: boolean("tracking_enabled").notNull().default(false),
  rawRetentionDays: integer("raw_retention_days").notNull().default(90),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const analyticsSalts = pgTable("analytics_salts", {
  day: timestamp("day", { withTimezone: true, mode: "date" }).primaryKey(),
  salt: bytea("salt").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => analyticsProperties.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull(),
    name: text("name").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true, mode: "date" }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    visitorHash: bytea("visitor_hash").notNull(),
    path: text("path").notNull(),
    referrerHost: text("referrer_host"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    country: text("country"),
    region: text("region"),
    city: text("city"),
    /** Vercel's approximate city point, rounded to 0.1° (about 10 km). Null before Dec 2026. */
    latitude: real("latitude"),
    longitude: real("longitude"),
    device: text("device"),
    browser: text("browser"),
    os: text("os"),
    props: jsonb("props").$type<Record<string, string | number>>().notNull().default({}),
  },
  (table) => [
    uniqueIndex("analytics_events_id_idx").on(table.propertyId, table.eventId),
    index("analytics_events_time_idx").on(table.propertyId, table.occurredAt),
    index("analytics_events_visitor_idx").on(table.propertyId, table.visitorHash, table.occurredAt),
  ],
);

export const conversionGoals = pgTable("conversion_goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  propertyId: uuid("property_id")
    .notNull()
    .references(() => analyticsProperties.id, { onDelete: "cascade" }),
  key: text("key").notNull(),
  label: text("label").notNull(),
  eventName: text("event_name").notNull(),
  enabled: boolean("enabled").notNull().default(true),
});
