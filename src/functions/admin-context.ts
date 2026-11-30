import { createServerFn } from "@tanstack/react-start";

import { requireActor } from "@/server/auth/middleware";

export const getAdminContext = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(({ context }) => {
    const { actor } = context;
    return {
      userId: actor.userId,
      email: actor.email,
      name: actor.name,
      isOwner: actor.isOwner,
      permissions: [...actor.permissions],
    };
  });
