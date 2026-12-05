import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { bookings, contacts } from "../../db/schema";
import { writeAudit } from "../../lib/audit";
import { ACTIVE_STATUSES } from "../scheduling/lifecycle";
import { likePattern, need, refuse, type Refusal } from "./access";

const PAGE_SIZE = 25;

export async function listContacts(actor: Actor, input: { q?: string | undefined; page: number }) {
  need(actor, "contacts.read");
  const filters = [eq(contacts.orgId, actor.orgId)];
  const q = input.q?.trim();
  if (q) {
    const pattern = likePattern(q);
    filters.push(
      sql`(${contacts.name} ILIKE ${pattern} ESCAPE '\\' OR ${contacts.emailNormalized} ILIKE ${pattern} ESCAPE '\\' OR ${contacts.company} ILIKE ${pattern} ESCAPE '\\')`,
    );
  }
  const where = and(...filters);
  const db = getDb();
  const [counted] = await db.select({ total: sql<number>`count(*)::int` }).from(contacts).where(where);
  const rows = await db
    .select({
      id: contacts.id,
      name: contacts.name,
      email: contacts.emailNormalized,
      company: contacts.company,
      bookings: sql<number>`count(${bookings.id})::int`,
      lastBookingAt: sql<Date | null>`max(${bookings.startAt})`,
    })
    .from(contacts)
    .leftJoin(bookings, eq(bookings.contactId, contacts.id))
    .where(where)
    .groupBy(contacts.id)
    .orderBy(sql`max(${bookings.startAt}) desc nulls last`, contacts.name)
    .limit(PAGE_SIZE)
    .offset((input.page - 1) * PAGE_SIZE);
  return {
    rows: rows.map((row) => ({
      ...row,
      lastBookingAt: row.lastBookingAt ? new Date(row.lastBookingAt).toISOString() : null,
    })),
    total: counted?.total ?? 0,
    pageSize: PAGE_SIZE,
  };
}

export async function getContact(actor: Actor, id: string) {
  need(actor, "contacts.read");
  const db = getDb();
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.orgId, actor.orgId)))
    .limit(1);
  if (!contact) return null;
  const calls = await db
    .select({
      id: bookings.id,
      reference: bookings.reference,
      status: bookings.status,
      startAt: bookings.startAt,
    })
    .from(bookings)
    .where(eq(bookings.contactId, id))
    .orderBy(desc(bookings.startAt));
  return {
    id: contact.id,
    name: contact.name,
    email: contact.emailNormalized,
    company: contact.company ?? "",
    role: contact.role ?? "",
    teamSize: contact.teamSize ?? "",
    erased: contact.emailNormalized.endsWith("@invalid"),
    canUpdate: actor.permissions.has("contacts.update"),
    canErase: actor.permissions.has("contacts.delete"),
    bookings: calls.map((row) => ({ ...row, startAt: row.startAt.toISOString() })),
  };
}

export async function updateContact(
  actor: Actor,
  input: { id: string; name: string; company: string; role: string; teamSize: string },
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("contacts.update")) {
    return refuse("forbidden", "You don't have permission to update contacts.");
  }
  const name = input.name.trim();
  if (name.length < 1 || name.length > 120) return refuse("validation", "Enter a name.");
  const db = getDb();
  const [current] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, input.id), eq(contacts.orgId, actor.orgId)))
    .limit(1);
  if (!current) return refuse("not_found", "That contact doesn't exist.");
  if (current.emailNormalized.endsWith("@invalid")) {
    return refuse("erased", "This contact has been erased.");
  }
  const next = {
    name,
    company: input.company.trim() || null,
    role: input.role.trim() || null,
    teamSize: input.teamSize.trim() || null,
  };
  await db.transaction(async (tx) => {
    await tx.update(contacts).set({ ...next, updatedAt: new Date() }).where(eq(contacts.id, current.id));
    await writeAudit(tx, actor, {
      action: "contact.update",
      targetType: "contact",
      targetId: current.id,
      summary: `Updated contact ${current.emailNormalized}.`,
      diff: {
        before: { name: current.name, company: current.company, role: current.role, teamSize: current.teamSize },
        after: next,
      },
    });
  });
  return { ok: true };
}

export async function eraseContact(actor: Actor, id: string): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("contacts.delete")) {
    return refuse("forbidden", "You don't have permission to erase contacts.");
  }
  const db = getDb();
  const [current] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.orgId, actor.orgId)))
    .limit(1);
  if (!current) return refuse("not_found", "That contact doesn't exist.");
  const [upcoming] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.contactId, id),
        inArray(bookings.status, [...ACTIVE_STATUSES]),
        gte(bookings.startAt, new Date()),
      ),
    )
    .limit(1);
  if (upcoming) return refuse("upcoming", "Cancel their upcoming call first.");

  await db.transaction(async (tx) => {
    await tx
      .update(contacts)
      .set({
        name: "Erased contact",
        emailNormalized: `erased-${current.id}@invalid`,
        company: null,
        role: null,
        teamSize: null,
        updatedAt: new Date(),
      })
      .where(eq(contacts.id, current.id));
    await tx.update(bookings).set({ answers: {} }).where(eq(bookings.contactId, current.id));
    await writeAudit(tx, actor, {
      action: "contact.erase",
      targetType: "contact",
      targetId: current.id,
      summary: "Erased a contact.",
      diff: { after: { erased: true } },
    });
  });
  return { ok: true };
}
