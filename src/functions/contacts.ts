import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

export const listContacts = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z.object({ q: z.string().max(100).optional(), page: z.number().int().min(1).default(1) }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { listContacts: list } = await import("@/server/modules/admin/contacts");
    return list(context.actor, data);
  });

export const getContact = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { getContact: load } = await import("@/server/modules/admin/contacts");
    return load(context.actor, data.id);
  });

export const updateContact = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        name: z.string().trim().min(1).max(120),
        company: z.string().max(120).default(""),
        role: z.string().max(120).default(""),
        teamSize: z.string().max(40).default(""),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { updateContact: update } = await import("@/server/modules/admin/contacts");
    return update(context.actor, data);
  });

export const eraseContact = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { eraseContact: erase } = await import("@/server/modules/admin/contacts");
    return erase(context.actor, data.id);
  });
