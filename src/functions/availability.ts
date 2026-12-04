import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const windowSchema = z.object({ start: time, end: time });

export const getAvailabilityConfig = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { getAvailabilityConfig: load } = await import("@/server/modules/admin-ops/availability");
    return load(context.actor);
  });

export const updateWeeklyHours = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        scheduleId: z.string().uuid(),
        timezone: z.string().min(1).max(80),
        rules: z.array(z.object({ weekday: z.number().int().min(0).max(6), startLocal: time, endLocal: time })).max(21),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { updateWeeklyHours: save } = await import("@/server/modules/admin-ops/availability");
    return save(context.actor, data);
  });

export const upsertOverride = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        scheduleId: z.string().uuid(),
        date: day,
        kind: z.enum(["closed", "custom"]),
        windows: z.array(windowSchema).max(3).optional(),
        note: z.string().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { upsertOverride: save } = await import("@/server/modules/admin-ops/availability");
    return save(context.actor, data);
  });

export const deleteOverride = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { deleteOverride: remove } = await import("@/server/modules/admin-ops/availability");
    return remove(context.actor, data);
  });

export const updateEventType = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        title: z.string().trim().min(1).max(120),
        durationMin: z.number().int(),
        slotStepMin: z.number().int(),
        bufferBeforeMin: z.number().int(),
        bufferAfterMin: z.number().int(),
        minNoticeMin: z.number().int(),
        horizonDays: z.number().int(),
        dailyCap: z.number().int().min(1).max(20).nullable(),
        cancelCutoffMin: z.number().int(),
        rescheduleCutoffMin: z.number().int(),
        reminderOffsetsMin: z.array(z.number().int()).max(3),
        active: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { updateEventType: save } = await import("@/server/modules/admin-ops/availability");
    return save(context.actor, data);
  });

export const previewSlots = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ from: day, to: day }).parse(input))
  .handler(async ({ context, data }) => {
    const { previewSlots: preview } = await import("@/server/modules/admin-ops/availability");
    return preview(context.actor, data);
  });
