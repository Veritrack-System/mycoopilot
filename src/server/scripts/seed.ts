import { eq } from "drizzle-orm";

import { ROLE_TEMPLATES } from "../authz/catalogue";
import { getDb, closeDb } from "../db/client";
import {
  analyticsProperties,
  conversionGoals,
  eventTypes,
  memberships,
  organisations,
  rolePermissions,
  roles,
  scheduleRules,
  schedules,
  user,
} from "../db/schema";
import { getServerEnv } from "../env";
import { initHomeContent } from "./content-init";
import { loadLocalEnv } from "./load-env";

loadLocalEnv();

const env = getServerEnv();
const email = env.BOOTSTRAP_OWNER_EMAIL?.toLowerCase();
if (!email) {
  console.error("Set BOOTSTRAP_OWNER_EMAIL in .env.local, then run pnpm db:seed again.");
  process.exit(1);
}

const db = getDb();
const existing = await db.select({ id: organisations.id }).from(organisations).limit(1);
if (existing.length > 0) {
  console.info("Workspace already exists. Seed left it unchanged.");
  await closeDb();
  process.exit(0);
}

const ownerUserId = crypto.randomUUID();
const orgId = crypto.randomUUID();
const membershipId = crypto.randomUUID();
const scheduleId = crypto.randomUUID();

await db.transaction(async (tx) => {
  await tx.insert(user).values({
    id: ownerUserId,
    name: "COOPilot",
    email,
    emailVerified: true,
  });
  await tx.insert(organisations).values({
    id: orgId,
    name: "COOPilot",
    slug: "coopilot",
    ownerMembershipId: membershipId,
  });
  await tx.insert(memberships).values({
    id: membershipId,
    orgId,
    userId: ownerUserId,
    status: "active",
  });

  for (const template of ROLE_TEMPLATES) {
    const [role] = await tx
      .insert(roles)
      .values({
        orgId,
        name: template.name,
        normalizedName: template.name.toLowerCase(),
        description: template.description,
        isTemplate: true,
      })
      .returning({ id: roles.id });
    if (!role) throw new Error(`Could not create the ${template.name} role.`);
    await tx
      .insert(rolePermissions)
      .values(template.permissions.map((permissionKey) => ({ roleId: role.id, permissionKey })));
  }

  await tx.insert(schedules).values({
    id: scheduleId,
    orgId,
    name: "Discovery hours",
    timezone: "Europe/London",
  });

  const windows = [
    ...[1, 2, 3, 4].flatMap((weekday) => [
      { weekday, startLocal: "09:30", endLocal: "12:30" },
      { weekday, startLocal: "13:30", endLocal: "17:00" },
    ]),
    { weekday: 5, startLocal: "09:30", endLocal: "13:00" },
  ];
  await tx.insert(scheduleRules).values(windows.map((window) => ({ scheduleId, ...window })));

  await tx.insert(eventTypes).values({
    orgId,
    slug: "discovery-call",
    title: "Discovery call",
    description: "A 30-minute call to see whether COOPilot is the right fit.",
    durationMin: 30,
    slotStepMin: 30,
    bufferBeforeMin: 0,
    bufferAfterMin: 15,
    // Same-day booking stays open until 2 hours before a slot (configurable: pnpm booking:policy).
    minNoticeMin: 2 * 60,
    horizonDays: 30,
    dailyCap: 4,
    cancelCutoffMin: 4 * 60,
    rescheduleCutoffMin: 4 * 60,
    reminderOffsetsMin: [24 * 60, 60],
    locationType: "google_meet",
    hostMembershipId: membershipId,
    scheduleId,
    intakeQuestions: [
      { id: "role", label: "Role", type: "text", required: false, maxLength: 120 },
      {
        id: "team-size",
        label: "Team size",
        type: "select",
        required: false,
        options: ["1–9", "10–24", "25–49", "50–99", "100+"],
      },
      {
        id: "prompt",
        label: "What's prompting the call?",
        type: "textarea",
        required: true,
        maxLength: 1000,
      },
    ],
  });

  const host = new URL(env.APP_URL).host;
  const [property] = await tx
    .insert(analyticsProperties)
    .values({
      orgId,
      publicKey: "cp_web",
      name: "COOPilot website",
      canonicalHost: host,
      allowedHosts: [...new Set([host, "localhost:8080", "127.0.0.1:8080"])],
      reportingTimezone: "Europe/London",
      trackingEnabled: false,
    })
    .returning({ id: analyticsProperties.id });
  if (!property) throw new Error("Could not create the analytics property.");
  await tx.insert(conversionGoals).values({
    propertyId: property.id,
    key: "booking_confirmed",
    label: "Discovery call booked",
    eventName: "booking_confirmed",
  });
  await initHomeContent(tx, orgId);
});

const saved = await db.select({ email: user.email }).from(user).where(eq(user.email, email));
console.info(
  `Workspace ready. Sign in as ${saved[0]?.email ?? email} once the admin screen is up.`,
);
await closeDb();
