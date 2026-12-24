import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

const BOOKING_STATUSES = [
  "pending_sync",
  "confirmed",
  "reschedule_sync",
  "needs_review",
  "failed",
  "cancelled",
  "completed",
  "no_show",
] as const;

const idInput = z.object({ id: z.string().uuid() });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const listBookings = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        status: z.array(z.enum(BOOKING_STATUSES)).optional(),
        from: day.optional(),
        to: day.optional(),
        q: z.string().max(100).optional(),
        sort: z.enum(["start_asc", "start_desc"]).optional(),
        page: z.number().int().min(1).default(1),
        pageSize: z.union([z.literal(25), z.literal(50)]).default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { listBookings: list } = await import("@/server/modules/admin-ops/bookings");
    return list(context.actor, data);
  });

export const listBookingCalendar = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        from: day,
        to: day,
        status: z.array(z.enum(BOOKING_STATUSES)).optional(),
        q: z.string().max(100).optional(),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { listBookingCalendar: list } = await import("@/server/modules/admin-ops/bookings");
    return list(context.actor, data);
  });

export const getBooking = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => idInput.parse(input))
  .handler(async ({ context, data }) => {
    const { getBooking: load } = await import("@/server/modules/admin-ops/bookings");
    return load(context.actor, data);
  });

export const cancelBookingAdmin = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    idInput.extend({ reason: z.string().trim().min(1).max(300), notifyAttendee: z.boolean() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { cancelBookingAdmin: cancel } = await import("@/server/modules/admin-ops/bookings");
    return cancel(context.actor, data);
  });

export const rescheduleBookingAdmin = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => idInput.extend({ start: z.string().datetime() }).parse(input))
  .handler(async ({ context, data }) => {
    const { rescheduleBookingAdmin: move } = await import("@/server/modules/admin-ops/bookings");
    return move(context.actor, data);
  });

export const getRescheduleSlots = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => idInput.extend({ from: day, to: day }).parse(input))
  .handler(async ({ context, data }) => {
    const { getRescheduleSlots: slots } = await import("@/server/modules/admin-ops/bookings");
    return slots(context.actor, data);
  });

export const setBookingOutcome = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    idInput.extend({ outcome: z.enum(["completed", "no_show"]) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { setBookingOutcome: set } = await import("@/server/modules/admin-ops/bookings");
    return set(context.actor, data);
  });

export const checkMeetNow = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => idInput.parse(input))
  .handler(async ({ context, data }) => {
    const { checkMeetNow: check } = await import("@/server/modules/admin-ops/bookings");
    return check(context.actor, data);
  });

export const addBookingNote = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => idInput.extend({ note: z.string().trim().min(1).max(1000) }).parse(input))
  .handler(async ({ context, data }) => {
    const { addBookingNote: add } = await import("@/server/modules/admin-ops/bookings");
    return add(context.actor, data);
  });

export const exportBookings = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        status: z.array(z.enum(BOOKING_STATUSES)).optional(),
        from: day.optional(),
        to: day.optional(),
        q: z.string().max(100).optional(),
        sort: z.enum(["start_asc", "start_desc"]).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { exportBookings: download } = await import("@/server/modules/admin-ops/bookings");
    return download(context.actor, data);
  });

export const exportBookingsReport = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({
        status: z.array(z.enum(BOOKING_STATUSES)).optional(),
        from: day.optional(),
        to: day.optional(),
        q: z.string().max(100).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { exportBookingsReport: report } = await import("@/server/modules/admin-ops/bookings");
    return report(context.actor, data);
  });

export const resolveNeedsReview = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    idInput.extend({ resolution: z.enum(["keep", "cancel"]) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { resolveNeedsReview: resolve } = await import("@/server/modules/admin-ops/bookings");
    return resolve(context.actor, data);
  });
