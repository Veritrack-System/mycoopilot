import { queryOptions } from "@tanstack/react-query";
import { createServerFn } from "@tanstack/react-start";

import { requireActor } from "./middleware";

async function loadActorSession() {
  const { getRequestHeaders } = await import("@tanstack/react-start/server");
  const { getAuth } = await import("@/server/auth/auth");
  const { ensureActor } = await import("@/server/modules/identity/invitations");
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() });
  if (!session) return { status: "signed-out" as const };
  const actor = await ensureActor(session.user.id);
  if (!actor) return { status: "no-access" as const, email: session.user.email };
  return {
    status: "ok" as const,
    admin: {
      userId: actor.userId,
      email: actor.email,
      name: actor.name,
      image: actor.image,
      isOwner: actor.isOwner,
      permissions: [...actor.permissions],
    },
  };
}

export const getAdminContext = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(({ context: { actor } }) => ({
    userId: actor.userId,
    email: actor.email,
    name: actor.name,
    image: actor.image,
    isOwner: actor.isOwner,
    permissions: [...actor.permissions],
  }));

/** Non-throwing session check for route guards. */
export const getAdminSession = createServerFn({ method: "GET" }).handler(async () => loadActorSession());

export type AdminSession = Awaited<ReturnType<typeof getAdminSession>>;
export type AdminUser = Extract<AdminSession, { status: "ok" }>["admin"];

export const adminSessionQuery = queryOptions({
  queryKey: ["admin", "session"],
  queryFn: () => getAdminSession(),
  staleTime: 60_000,
});
