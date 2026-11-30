import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const bookPageInput = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  tz: z.string().min(1).optional(),
});

export const loadBookPage = createServerFn({ method: "GET" })
  .validator((input: unknown) => bookPageInput.parse(input))
  .handler(async ({ data }) => {
    const { loadBookPageData } = await import("@/server/modules/scheduling/book-page");
    return loadBookPageData({
      ...(data.date ? { date: data.date } : {}),
      ...(data.tz ? { tz: data.tz } : {}),
    });
  });

export const loadManagePage = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ token: z.string().min(1).max(200) }).parse(input))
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
