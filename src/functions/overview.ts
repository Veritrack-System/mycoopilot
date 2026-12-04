import { createServerFn } from "@tanstack/react-start";

import { requireActor } from "./middleware";

export const getOverview = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { getOverview: load } = await import("@/server/modules/admin-ops/overview");
    return load(context.actor);
  });
