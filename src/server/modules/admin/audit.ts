import { and, desc, eq, gte, lt, sql } from "drizzle-orm";

import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { auditLogs, memberships, schedules, user } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { addDays, zonedLocalToUtc } from "../scheduling/time";
import { likePattern, need } from "./access";

const PAGE_SIZE = 50;

async function hostZone(orgId: string) {
  const [row] = await getDb()
    .select({ timezone: schedules.timezone })
    .from(schedules)
    .where(eq(schedules.orgId, orgId))
    .limit(1);
  return row?.timezone ?? "Europe/London";
}

function dayBound(date: string, zone: string) {
  const instant = zonedLocalToUtc(date, "00:00", zone);
  if (!instant) throw new AppError("validation", "That date isn't valid.");
  return instant;
}

export async function listAuditLogs(
  actor: Actor,
  input: {
    from?: string | undefined;
    to?: string | undefined;
    actorId?: string | undefined;
    area?: string | undefined;
    q?: string | undefined;
    page: number;
  },
) {
  need(actor, "audit.read");
  const zone = await hostZone(actor.orgId);
  const filters = [eq(auditLogs.orgId, actor.orgId)];
  if (input.from) filters.push(gte(auditLogs.createdAt, dayBound(input.from, zone)));
  if (input.to) filters.push(lt(auditLogs.createdAt, dayBound(addDays(input.to, 1), zone)));
  if (input.actorId) filters.push(eq(auditLogs.actorMembershipId, input.actorId));
  if (input.area) filters.push(sql`split_part(${auditLogs.action}, '.', 1) = ${input.area}`);
  const q = input.q?.trim();
  if (q) filters.push(sql`${auditLogs.summary} ILIKE ${likePattern(q)} ESCAPE '\\'`);
  const where = and(...filters);
  const db = getDb();
  const [counted] = await db.select({ total: sql<number>`count(*)::int` }).from(auditLogs).where(where);
  const rows = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      summary: auditLogs.summary,
      createdAt: auditLogs.createdAt,
      actorType: auditLogs.actorType,
      actorName: user.name,
      actorEmail: user.email,
      actorMembershipId: auditLogs.actorMembershipId,
    })
    .from(auditLogs)
    .leftJoin(memberships, eq(memberships.id, auditLogs.actorMembershipId))
    .leftJoin(user, eq(user.id, memberships.userId))
    .where(where)
    .orderBy(desc(auditLogs.createdAt))
    .limit(PAGE_SIZE)
    .offset((input.page - 1) * PAGE_SIZE);
  return {
    rows: rows.map((row) => ({
      id: row.id,
      action: row.action,
      area: row.action.split(".")[0] ?? row.action,
      summary: row.summary,
      createdAt: row.createdAt.toISOString(),
      actorMembershipId: row.actorMembershipId,
      who:
        row.actorName && row.actorEmail
          ? { name: row.actorName, email: row.actorEmail }
          : { name: row.actorType === "visitor" ? "Visitor" : "System", email: null },
    })),
    total: counted?.total ?? 0,
    pageSize: PAGE_SIZE,
    hostTimezone: zone,
    areas: await areas(actor.orgId),
    members: await members(actor.orgId),
  };
}

async function areas(orgId: string) {
  const rows = await getDb()
    .select({ area: sql<string>`distinct split_part(${auditLogs.action}, '.', 1)` })
    .from(auditLogs)
    .where(eq(auditLogs.orgId, orgId));
  return rows.map((row) => row.area).filter(Boolean).sort();
}

async function members(orgId: string) {
  const rows = await getDb()
    .select({ id: memberships.id, name: user.name, email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.orgId, orgId));
  return rows;
}

export async function getAuditEntry(actor: Actor, id: string) {
  need(actor, "audit.read");
  const [row] = await getDb()
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      summary: auditLogs.summary,
      createdAt: auditLogs.createdAt,
      actorType: auditLogs.actorType,
      diff: auditLogs.diff,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      actorName: user.name,
      actorEmail: user.email,
    })
    .from(auditLogs)
    .leftJoin(memberships, eq(memberships.id, auditLogs.actorMembershipId))
    .leftJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(auditLogs.id, id), eq(auditLogs.orgId, actor.orgId)))
    .limit(1);
  if (!row) return null;
  const { diff, ...rest } = row;
  return {
    ...rest,
    diff: diff == null ? null : JSON.stringify(diff),
    area: row.action.split(".")[0] ?? row.action,
    createdAt: row.createdAt.toISOString(),
    who:
      row.actorName && row.actorEmail
        ? { name: row.actorName, email: row.actorEmail }
        : { name: row.actorType === "visitor" ? "Visitor" : "System", email: null },
  };
}
