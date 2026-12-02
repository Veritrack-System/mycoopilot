import { getDb } from "../../db/client";
import { analyticsProperties } from "../../db/schema";
import { purgeOldEvents, rotateSalts } from "./visitor";

/**
 * Daily: forget old salts (yesterday's hashes become unlinkable) and delete raw events past
 * each property's retention window. Fits the daily Vercel Hobby cron.
 */
export async function runAnalyticsHousekeeping(
  now = new Date(),
): Promise<{ salts: number; events: number }> {
  const salts = await rotateSalts(now);
  const properties = await getDb()
    .select({
      id: analyticsProperties.id,
      orgId: analyticsProperties.orgId,
      allowedHosts: analyticsProperties.allowedHosts,
      trackingEnabled: analyticsProperties.trackingEnabled,
      reportingTimezone: analyticsProperties.reportingTimezone,
      rawRetentionDays: analyticsProperties.rawRetentionDays,
    })
    .from(analyticsProperties);
  let events = 0;
  for (const property of properties) events += await purgeOldEvents(property, now);
  return { salts, events };
}
