import { createMiddleware } from "@tanstack/react-start";

import { AppError } from "../lib/errors";
import type { Actor } from "../authz/resolve";

export const requireActor = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const { getRequestHeaders } = await import("@tanstack/react-start/server");
  const { getAuth } = await import("./auth");
  const { resolveActor } = await import("../authz/resolve");
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() });
  if (!session) throw new AppError("unauthenticated", "Sign in required.");
  const actor = await resolveActor(session.user.id);
  if (!actor) throw new AppError("forbidden", "This account is not a member of the workspace.");
  return next({ context: { actor } });
});

export type ActorContext = { actor: Actor };
