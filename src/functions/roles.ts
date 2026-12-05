import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

const roleBody = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(300).default(""),
  permissions: z.array(z.string()).default([]),
});

export const listRoles = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { listRoles: list } = await import("@/server/modules/admin/roles");
    return list(context.actor);
  });

export const getRole = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { getRole: load } = await import("@/server/modules/admin/roles");
    return load(context.actor, data.id);
  });

export const permissionCatalogue = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { permissionCatalogue: catalogue } = await import("@/server/modules/admin/roles");
    return catalogue(context.actor);
  });

export const createRole = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => roleBody.parse(input))
  .handler(async ({ context, data }) => {
    const { createRole: create } = await import("@/server/modules/admin/roles");
    return create(context.actor, data);
  });

export const updateRole = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => roleBody.extend({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { updateRole: update } = await import("@/server/modules/admin/roles");
    return update(context.actor, data);
  });

export const deleteRole = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { deleteRole: remove } = await import("@/server/modules/admin/roles");
    return remove(context.actor, data.id);
  });

export const previewRoleChange = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid(), permissions: z.array(z.string()) }).parse(input))
  .handler(async ({ context, data }) => {
    const { previewRoleChange: preview } = await import("@/server/modules/admin/roles");
    return preview(context.actor, data);
  });
