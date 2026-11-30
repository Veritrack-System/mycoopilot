import { and, eq, gt } from "drizzle-orm";

import { getDb } from "../../db/client";
import { invitations, organisations } from "../../db/schema";
import { getServerEnv } from "../../env";

/** Invite-only, plus the bootstrap owner when the workspace has no owner yet. */
export async function isSignupAllowed(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const db = getDb();
  const [invite] = await db
    .select({ id: invitations.id })
    .from(invitations)
    .where(
      and(
        eq(invitations.emailNormalized, normalized),
        eq(invitations.status, "pending"),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (invite) return true;

  const bootstrap = getServerEnv().BOOTSTRAP_OWNER_EMAIL?.toLowerCase();
  if (bootstrap !== normalized) return false;
  const [org] = await db
    .select({ ownerMembershipId: organisations.ownerMembershipId })
    .from(organisations)
    .limit(1);
  return org?.ownerMembershipId == null;
}
