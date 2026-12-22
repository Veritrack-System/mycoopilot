/**
 * View or change the website analytics property until the admin Settings screen exists.
 *
 *   pnpm analytics:property                               show it
 *   pnpm analytics:property --enable                      start collecting (tracking is off after seeding)
 *   pnpm analytics:property --disable                     stop collecting; existing data stays
 *   pnpm analytics:property --host=mycoopilot.vercel.app  allow another host (repeat the flag for more)
 *   pnpm analytics:property --remove-host=old.example.com
 *   pnpm analytics:property --timezone=Europe/London --retention=90
 */
import { eq, sql } from "drizzle-orm";

import { HOST_HINT, normalizeHost } from "@/lib/analytics/hosts";
import { isTimeZone } from "@/lib/booking";
import { closeDb, getDb } from "../db/client";
import { analyticsEvents, analyticsProperties } from "../db/schema";
import { DEFAULT_PROPERTY_KEY } from "../modules/analytics/visitor";
import { loadLocalEnv } from "./load-env";

loadLocalEnv();

const args = process.argv.slice(2);
const values = (name: string) =>
  args
    .filter((arg) => arg.startsWith(`--${name}=`))
    .map((arg) =>
      arg
        .slice(name.length + 3)
        .trim()
        .toLowerCase(),
    );
const has = (name: string) => args.includes(`--${name}`);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const db = getDb();
const [property] = await db
  .select()
  .from(analyticsProperties)
  .where(eq(analyticsProperties.publicKey, DEFAULT_PROPERTY_KEY));
if (!property) fail("No analytics property yet. Run pnpm db:seed first.");

const changes: Partial<typeof analyticsProperties.$inferInsert> = {};
if (has("enable") && has("disable")) fail("Choose --enable or --disable, not both.");
if (has("enable")) changes.trackingEnabled = true;
if (has("disable")) changes.trackingEnabled = false;

const add = values("host");
const remove = values("remove-host");
for (const host of add) if (!normalizeHost(host)) fail(`"${host}" is not a host. ${HOST_HINT}`);
if (add.length > 0 || remove.length > 0) {
  changes.allowedHosts = [...new Set([...property.allowedHosts, ...add])].filter(
    (host) => !remove.includes(host),
  );
}
const timezone = args.find((arg) => arg.startsWith("--timezone="))?.slice(11);
if (timezone) {
  if (!isTimeZone(timezone)) fail(`Unknown time zone ${timezone}.`);
  changes.reportingTimezone = timezone;
}
const retention = values("retention")[0];
if (retention) {
  const days = Number(retention);
  if (!Number.isInteger(days) || days < 7 || days > 730)
    fail("--retention must be between 7 and 730 days.");
  changes.rawRetentionDays = days;
}

const current =
  Object.keys(changes).length > 0
    ? (
        await db
          .update(analyticsProperties)
          .set(changes)
          .where(eq(analyticsProperties.id, property.id))
          .returning()
      )[0]!
    : property;

const [stats] = await db
  .select({
    events: sql<number>`count(*)::int`,
    latest: sql<string | null>`max(${analyticsEvents.occurredAt})::text`,
  })
  .from(analyticsEvents)
  .where(eq(analyticsEvents.propertyId, property.id));

console.info(`
${current.name} (${current.publicKey})
  Tracking        ${current.trackingEnabled ? "ON" : "off"}
  Allowed hosts   ${current.allowedHosts.join(", ")} (+ the host in APP_URL)
  Reporting zone  ${current.reportingTimezone}
  Raw retention   ${current.rawRetentionDays} days
  Events stored   ${stats?.events ?? 0}${stats?.latest ? `, latest ${stats.latest}` : ""}
${Object.keys(changes).length > 0 ? "\nSaved. Running servers pick this up within a minute.\n" : ""}`);
await closeDb();
