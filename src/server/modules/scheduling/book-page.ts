import type { SlotsResult } from "@/lib/booking";
import { AppError } from "../../lib/errors";
import { loadPublicSlots } from "./availability";
import { bookingIdForToken } from "./manage";

/** Slots for the booking page, or a message safe to show visitors. */
export async function loadSlotsResult(input: { token?: string }): Promise<SlotsResult> {
  try {
    const ignoreBookingId = input.token ? await bookingIdForToken(input.token) : null;
    const slots = await loadPublicSlots({ ...(ignoreBookingId ? { ignoreBookingId } : {}) });
    return { ok: true, slots };
  } catch (error) {
    return { ok: false, message: publicMessage(error) };
  }
}

function publicMessage(error: unknown): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof Error && error.name === "CalendarNotConnected") {
    return "Online booking is paused for a moment while our calendar reconnects. Please try again shortly.";
  }
  console.error(error);
  return "Booking is temporarily unavailable. Please try again in a few minutes.";
}
