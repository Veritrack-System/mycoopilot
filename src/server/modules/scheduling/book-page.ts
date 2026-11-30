import { randomToken } from "../../lib/crypto";
import { AppError } from "../../lib/errors";
import { isTimeZone } from "@/lib/booking";
import { addDays, dateKey, localParts } from "./time";
import { loadPublicSlots, type PublicSlots } from "./availability";

export type BookPageData =
  | (PublicSlots & { ok: true; selected: string; idempotencyKey: string })
  | { ok: false; timezone: string; message: string };

export async function loadBookPageData(input: { date?: string; tz?: string }): Promise<BookPageData> {
  const timezone = input.tz && isTimeZone(input.tz) ? input.tz : "Europe/London";
  const today = dateKey(localParts(new Date(), timezone));
  try {
    const slots = await loadPublicSlots({
      from: today,
      to: addDays(today, 30),
      tz: timezone,
    });
    const requested = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : undefined;
    const selected =
      (requested && slots.days.some((day) => day.date === requested) ? requested : undefined) ??
      slots.days.find((day) => day.slots.length > 0)?.date ??
      requested ??
      today;
    return { ok: true, ...slots, selected, idempotencyKey: randomToken() };
  } catch (error) {
    return { ok: false, timezone, message: publicMessage(error) };
  }
}

function publicMessage(error: unknown): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof Error && error.name === "CalendarNotConnected") {
    return "Booking is not available until the calendar is connected.";
  }
  return "Booking is temporarily unavailable.";
}
