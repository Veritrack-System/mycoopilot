import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getBookingSlots = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z.object({ token: z.string().min(1).max(200).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const { loadSlotsResult } = await import("@/server/modules/scheduling/book-page");
    return loadSlotsResult(data.token ? { token: data.token } : {});
  });

export const loadManagePage = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ token: z.string().min(1).max(200) }).parse(input))
  .handler(async ({ data }) => {
    const { loadManagedBooking } = await import("@/server/modules/scheduling/manage");
    try {
      const booking = await loadManagedBooking(data.token);
      return { unavailable: false as const, booking };
    } catch (error) {
      console.error(error);
      return { unavailable: true as const, booking: null };
    }
  });
