import { and, eq } from "drizzle-orm";

import { HOST_HINT, normalizeHost } from "@/lib/analytics/hosts";

import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { analyticsProperties, calendarConnections, organisations } from "../../db/schema";
import { MEET_SCOPE, autoOutcomesFrom } from "../scheduling/attendance";
import { writeAudit } from "../../lib/audit";
import { getServerEnv } from "../../env";
import { need, refuse, type Refusal } from "./access";

type OrgSettings = {
  content?: { requireApproval?: boolean };
  bookings?: { autoOutcomes?: boolean };
} & Record<string, unknown>;

export type MeetAccess = "granted" | "missing" | "disconnected";

/** Whether the connected Google account allowed COOPilot to read Meet attendance. */
async function meetAccess(orgId: string): Promise<MeetAccess> {
  const [connection] = await getDb()
    .select({ scopes: calendarConnections.scopes })
    .from(calendarConnections)
    .where(and(eq(calendarConnections.orgId, orgId), eq(calendarConnections.status, "connected")))
    .limit(1);
  if (!connection) return "disconnected";
  return connection.scopes.includes(MEET_SCOPE) ? "granted" : "missing";
}

async function organisation(orgId: string) {
  const [org] = await getDb()
    .select({ id: organisations.id, name: organisations.name, settings: organisations.settings })
    .from(organisations)
    .where(eq(organisations.id, orgId))
    .limit(1);
  return org ?? null;
}

async function property(orgId: string) {
  const [row] = await getDb()
    .select()
    .from(analyticsProperties)
    .where(eq(analyticsProperties.orgId, orgId))
    .limit(1);
  return row ?? null;
}

export async function getSettings(actor: Actor) {
  need(actor, "settings.read");
  const org = await organisation(actor.orgId);
  const analytics = await property(actor.orgId);
  const settings = (org?.settings ?? {}) as OrgSettings;
  return {
    name: org?.name ?? "",
    requireApproval: settings.content?.requireApproval !== false,
    autoOutcomes: autoOutcomesFrom(settings),
    meetAccess: await meetAccess(actor.orgId),
    trackingEnabled: analytics?.trackingEnabled ?? false,
    allowedHosts: analytics?.allowedHosts ?? [],
    appHost: appHost(),
    rawRetentionDays: analytics?.rawRetentionDays ?? 90,
    canUpdate: actor.permissions.has("settings.update"),
    canAnalytics: actor.permissions.has("analytics.settings.manage"),
    canPrivacy: actor.permissions.has("privacy.manage"),
  };
}

export async function updateOrganisation(actor: Actor, input: { name: string }): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("settings.update")) {
    return refuse("forbidden", "You don't have permission to update settings.");
  }
  const name = input.name.trim();
  if (name.length < 1 || name.length > 80) return refuse("validation", "Enter a name of 1–80 characters.");
  const current = await organisation(actor.orgId);
  if (!current) return refuse("not_found", "The organisation doesn't exist.");
  await getDb().transaction(async (tx) => {
    await tx.update(organisations).set({ name }).where(eq(organisations.id, actor.orgId));
    await writeAudit(tx, actor, {
      action: "settings.organisation",
      targetType: "organisation",
      targetId: actor.orgId,
      summary: `Renamed the organisation to ${name}.`,
      diff: { before: { name: current.name }, after: { name } },
    });
  });
  return { ok: true };
}

export async function updateWebsiteSettings(
  actor: Actor,
  input: { requireApproval: boolean },
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("settings.update")) {
    return refuse("forbidden", "You don't have permission to update settings.");
  }
  const current = await organisation(actor.orgId);
  if (!current) return refuse("not_found", "The organisation doesn't exist.");
  const settings = (current.settings ?? {}) as OrgSettings;
  const next: OrgSettings = {
    ...settings,
    content: { ...(settings.content ?? {}), requireApproval: input.requireApproval },
  };
  await getDb().transaction(async (tx) => {
    await tx.update(organisations).set({ settings: next }).where(eq(organisations.id, actor.orgId));
    await writeAudit(tx, actor, {
      action: "settings.website",
      targetType: "organisation",
      targetId: actor.orgId,
      summary: input.requireApproval
        ? "Website changes now need approval."
        : "Editors with Publish can publish straight away.",
      diff: { before: { requireApproval: settings.content?.requireApproval !== false }, after: { requireApproval: input.requireApproval } },
    });
  });
  return { ok: true };
}

/**
 * Meeting outcomes: when on, finished calls close themselves from the Meet record.
 * Turning it on needs the Meet permission on the Google connection; turning it off never does.
 */
export async function updateMeetingSettings(
  actor: Actor,
  input: { autoOutcomes: boolean },
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("settings.update")) {
    return refuse("forbidden", "You don't have permission to update settings.");
  }
  const current = await organisation(actor.orgId);
  if (!current) return refuse("not_found", "The organisation doesn't exist.");
  if (input.autoOutcomes) {
    const access = await meetAccess(actor.orgId);
    if (access !== "granted") {
      return refuse(
        "validation",
        access === "disconnected"
          ? "Connect Google Calendar first, and allow Meet when Google asks."
          : "Reconnect Google Calendar and allow Meet, then turn this on.",
      );
    }
  }
  const settings = (current.settings ?? {}) as OrgSettings;
  const before = autoOutcomesFrom(settings);
  const next: OrgSettings = { ...settings, bookings: { ...(settings.bookings ?? {}), autoOutcomes: input.autoOutcomes } };
  await getDb().transaction(async (tx) => {
    await tx.update(organisations).set({ settings: next }).where(eq(organisations.id, actor.orgId));
    await writeAudit(tx, actor, {
      action: "settings.meeting_outcomes",
      targetType: "organisation",
      targetId: actor.orgId,
      summary: input.autoOutcomes
        ? "Finished calls now close themselves from the Google Meet record."
        : "Finished calls are now marked by hand.",
      diff: { before: { autoOutcomes: before }, after: { autoOutcomes: input.autoOutcomes } },
    });
  });
  return { ok: true };
}

function cleanHosts(hosts: string[]): { ok: true; hosts: string[] } | Refusal {
  if (hosts.length < 1 || hosts.length > 10) {
    return refuse("validation", "Enter between 1 and 10 hosts.");
  }
  const cleaned: string[] = [];
  for (const host of hosts) {
    const value = normalizeHost(host);
    if (!value) return refuse("validation", `"${host.trim().slice(0, 60)}" isn't a host. ${HOST_HINT}`);
    if (!cleaned.includes(value)) cleaned.push(value);
  }
  return { ok: true, hosts: cleaned };
}

/** The site's own host (from APP_URL). Analytics always counts it, listed or not. */
function appHost(): string | null {
  try {
    return new URL(getServerEnv().APP_URL).host.toLowerCase();
  } catch {
    return null;
  }
}

export async function updateAnalyticsSettings(
  actor: Actor,
  input: { trackingEnabled: boolean; allowedHosts: string[] },
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("analytics.settings.manage")) {
    return refuse("forbidden", "You don't have permission to change analytics.");
  }
  const hosts = cleanHosts(input.allowedHosts);
  if (!hosts.ok) return hosts;
  const current = await property(actor.orgId);
  if (!current) return refuse("not_found", "Analytics isn't set up yet.");
  await getDb().transaction(async (tx) => {
    await tx
      .update(analyticsProperties)
      .set({ trackingEnabled: input.trackingEnabled, allowedHosts: hosts.hosts })
      .where(eq(analyticsProperties.id, current.id));
    await writeAudit(tx, actor, {
      action: "settings.analytics",
      targetType: "analytics_property",
      targetId: current.id,
      summary: "Updated analytics settings.",
      diff: {
        before: { trackingEnabled: current.trackingEnabled, allowedHosts: current.allowedHosts },
        after: { trackingEnabled: input.trackingEnabled, allowedHosts: hosts.hosts },
      },
    });
  });
  return { ok: true };
}

export async function updateRetention(
  actor: Actor,
  input: { rawRetentionDays: number },
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("privacy.manage")) {
    return refuse("forbidden", "You don't have permission to change data retention.");
  }
  if (!Number.isInteger(input.rawRetentionDays) || input.rawRetentionDays < 30 || input.rawRetentionDays > 730) {
    return refuse("validation", "Keep raw analytics for between 30 and 730 days.");
  }
  const current = await property(actor.orgId);
  if (!current) return refuse("not_found", "Analytics isn't set up yet.");
  await getDb().transaction(async (tx) => {
    await tx
      .update(analyticsProperties)
      .set({ rawRetentionDays: input.rawRetentionDays })
      .where(eq(analyticsProperties.id, current.id));
    await writeAudit(tx, actor, {
      action: "settings.retention",
      targetType: "analytics_property",
      targetId: current.id,
      summary: `Raw analytics are now kept for ${input.rawRetentionDays} days.`,
      diff: { before: { rawRetentionDays: current.rawRetentionDays }, after: { rawRetentionDays: input.rawRetentionDays } },
    });
  });
  return { ok: true };
}
