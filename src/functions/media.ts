import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

export const mediaStatus = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { storageStatus } = await import("@/server/modules/content/media");
    return storageStatus(context.actor);
  });

export const listMediaAssets = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { listMedia } = await import("@/server/modules/content/media");
    return listMedia(context.actor);
  });

export const createMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { createUpload } = await import("@/server/modules/content/media");
    return createUpload(context.actor);
  });

export const finalizeMediaUpload = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ publicId: z.string().min(1), alt: z.string().min(1).max(200) }).parse(input))
  .handler(async ({ context, data }) => {
    const { finalizeUpload } = await import("@/server/modules/content/media");
    return finalizeUpload(context.actor, data);
  });

export const updateMediaAsset = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid(), alt: z.string().min(1).max(200) }).parse(input))
  .handler(async ({ context, data }) => {
    const { updateMedia } = await import("@/server/modules/content/media");
    return updateMedia(context.actor, data);
  });

export const deleteMediaAsset = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { deleteMedia } = await import("@/server/modules/content/media");
    return deleteMedia(context.actor, data);
  });

export type MediaAsset = Awaited<ReturnType<typeof listMediaAssets>>[number];
