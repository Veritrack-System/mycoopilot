import type { Actor } from "../authz/resolve";
import { auditLogs } from "../db/schema";
import type { Executor } from "../modules/notifications/outbox";

/**
 * Writes one audit_logs row for a change a member made.
 *
 * Call it with the transaction (`tx`) that makes the change, so the change and its record
 * are saved together or not at all.
 *
 *   await writeAudit(tx, actor, {
 *     action: "member.disable",          // area.verb, lowercase
 *     targetType: "membership",
 *     targetId: membershipId,
 *     summary: `Disabled ${email}`,      // one plain sentence, shown in the Audit log screen
 *     diff: { before: { status: "active" }, after: { status: "disabled" } },
 *   });
 *
 * Never put secrets, tokens or sign-in codes in `summary` or `diff`.
 */
export async function writeAudit(
  db: Executor,
  actor: Pick<Actor, "orgId" | "membershipId">,
  entry: {
    action: string;
    targetType: string;
    targetId?: string | null;
    summary: string;
    diff?: Record<string, unknown>;
  },
): Promise<void> {
  await db.insert(auditLogs).values({
    orgId: actor.orgId,
    actorMembershipId: actor.membershipId,
    actorType: "member",
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    summary: entry.summary,
    ...(entry.diff ? { diff: entry.diff } : {}),
  });
}
