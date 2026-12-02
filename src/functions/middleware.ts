import { createMiddleware } from "@tanstack/react-start";

/**
 * Every protected server function starts with this: a signed-in, active member, resolved
 * fresh from the database on each call. Lives outside `src/server/**` because client code
 * imports the server functions that use it; the server modules load inside `.server()`,
 * which never ships to the browser.
 */
export const requireActor = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const [{ getRequestHeaders }, { getAuth }, { resolveActor }, { AppError }] = await Promise.all([
    import("@tanstack/react-start/server"),
    import("@/server/auth/auth"),
    import("@/server/authz/resolve"),
    import("@/server/lib/errors"),
  ]);
  const session = await getAuth().api.getSession({ headers: getRequestHeaders() });
  if (!session) throw new AppError("unauthenticated", "Sign in required.");
  const actor = await resolveActor(session.user.id);
  if (!actor) throw new AppError("forbidden", "This account is not a member of the workspace.");
  return next({ context: { actor } });
});
