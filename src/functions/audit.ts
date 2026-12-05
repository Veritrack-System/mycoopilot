import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const listAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        from: day.optional(),
        to: day.optional(),
        actorId: z.string().uuid().optional(),
        area: z.string().max(40).optional(),
        q: z.string().max(100).optional(),
        page: z.number().int().min(1).default(1),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { listAuditLogs: list } = await import("@/server/modules/admin/audit");
    return list(context.actor, data);
  });

export const getAuditEntry = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { getAuditEntry: load } = await import("@/server/modules/admin/audit");
    return load(context.actor, data.id);
  });
