import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { getProfile: load } = await import("@/server/modules/admin/profile");
    return load(context.actor);
  });

export const prepareAvatarUpload = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { prepareAvatarUpload: prepare } = await import("@/server/modules/admin/profile");
    return prepare(context.actor);
  });

export const updateProfileName = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ name: z.string().trim().min(1).max(80) }).parse(input))
  .handler(async ({ context, data }) => {
    const { updateProfileName: update } = await import("@/server/modules/admin/profile");
    return update(context.actor, data);
  });

export const saveAvatar = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ publicId: z.string().min(1).max(300) }).parse(input))
  .handler(async ({ context, data }) => {
    const { saveAvatar: save } = await import("@/server/modules/admin/profile");
    return save(context.actor, data);
  });

export const clearAvatar = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { clearAvatar: clear } = await import("@/server/modules/admin/profile");
    return clear(context.actor);
  });
