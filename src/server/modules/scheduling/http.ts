import { z } from "zod";

import { DISCOVERY_SLUG, isTimeZone } from "@/lib/booking";
import { AppError, appErrorResponse } from "../../lib/errors";
import { runJobsNow } from "../../jobs/runner";
import { conversionTag } from "../analytics/attribution";
import { createBookingInput, createPublicBooking } from "./create-booking";
import { loadPublicSlots } from "./availability";
import { bookingIdForToken } from "./manage";
import { cancelBooking, rescheduleBooking } from "./lifecycle";

const slotsQuery = z.object({
  event: z.string().min(1).max(80).default(DISCOVERY_SLUG),
  token: z.string().min(1).max(200).optional(),
});

/** GET /api/booking/slots?event=…[&token=manage-token] */
export async function handleSlots(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const parsed = slotsQuery.safeParse({
      event: url.searchParams.get("event") ?? undefined,
      token: url.searchParams.get("token") ?? undefined,
    });
    if (!parsed.success) throw new AppError("validation", "Check the booking link.");
    const ignoreBookingId = parsed.data.token ? await bookingIdForToken(parsed.data.token) : null;
    const slots = await loadPublicSlots({
      event: parsed.data.event,
      ...(ignoreBookingId ? { ignoreBookingId } : {}),
    });
    return Response.json(slots, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return bookingError(error);
  }
}

/** POST /api/booking — JSON from the booking flow, or a plain form post without JavaScript. */
export async function handleCreateBooking(request: Request): Promise<Response> {
  const form = await readBookingInput(request);
  try {
    const parsed = createBookingInput.safeParse(form.value);
    if (!parsed.success) {
      throw new AppError("validation", "Check the highlighted fields.", fieldErrors(parsed.error));
    }
    if (!isTimeZone(parsed.data.timezone)) throw new AppError("validation", "Choose a valid time zone.");
    const created = await createPublicBooking(parsed.data, {
      ip: clientIp(request),
      conversion: await conversionTag(request),
    });
    // Send the confirmation emails now rather than waiting for the job tick.
    await runJobsNow(created.jobIds).catch((error: unknown) => console.error("Inline email send failed", error));
    if (form.kind === "form") return redirect(`/book/manage/${created.manageToken}?new=1`);
    return Response.json(
      {
        status: created.status,
        reference: created.reference,
        start: created.start,
        end: created.end,
        timezone: created.timezone,
        meetUrl: created.meetUrl,
        manageToken: created.manageToken,
      },
      { status: 201 },
    );
  } catch (error) {
    if (!(error instanceof AppError)) console.error(error);
    if (form.kind === "form") {
      const code = error instanceof AppError ? (error.reason ?? error.code) : "unavailable";
      const params = new URLSearchParams({ error: code });
      return redirect(`/book?${params.toString()}`);
    }
    return bookingError(error);
  }
}

const manageInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), token: z.string().min(1).max(200), reason: z.string().max(500).optional() }),
  z.object({
    action: z.literal("reschedule"),
    token: z.string().min(1).max(200),
    start: z.string().datetime(),
    timezone: z.string().min(1).max(64).optional(),
  }),
]);

/** POST /api/booking/manage — cancel or reschedule with the manage link's token. */
export async function handleManageBooking(request: Request): Promise<Response> {
  const type = request.headers.get("content-type") ?? "";
  const isForm = !type.includes("application/json");
  let raw: Record<string, unknown> = {};
  let token = "";
  try {
    raw = isForm ? Object.fromEntries((await request.formData()).entries()) : ((await request.json()) as Record<string, unknown>);
    token = typeof raw["token"] === "string" ? raw["token"] : "";
    const parsed = manageInput.safeParse(raw);
    if (!parsed.success) throw new AppError("validation", "Check the request and try again.");
    const bookingId = await bookingIdForToken(parsed.data.token);
    if (!bookingId) throw new AppError("not_found", "This link is no longer valid.");

    let jobIds: string[];
    if (parsed.data.action === "cancel") {
      jobIds = await cancelBooking({
        bookingId,
        by: "attendee",
        reason: parsed.data.reason ?? null,
        enforceCutoff: true,
      });
    } else {
      const timezone = parsed.data.timezone && isTimeZone(parsed.data.timezone) ? parsed.data.timezone : undefined;
      jobIds = await rescheduleBooking({
        bookingId,
        start: new Date(parsed.data.start),
        ...(timezone ? { timezone } : {}),
        by: "attendee",
        enforceCutoff: true,
      });
    }
    await runJobsNow(jobIds).catch((error: unknown) => console.error("Inline job run failed", error));
    if (isForm) return redirect(`/book/manage/${encodeURIComponent(token)}?done=${parsed.data.action}`);
    return Response.json({ ok: true, action: parsed.data.action });
  } catch (error) {
    if (!(error instanceof AppError)) console.error(error);
    if (isForm && token) {
      const code = error instanceof AppError ? (error.reason ?? error.code) : "unavailable";
      return redirect(`/book/manage/${encodeURIComponent(token)}?error=${encodeURIComponent(code)}`);
    }
    return bookingError(error);
  }
}

async function readBookingInput(request: Request): Promise<{ kind: "json" | "form"; value: Record<string, unknown> }> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    try {
      return { kind: "json", value: (await request.json()) as Record<string, unknown> };
    } catch {
      return { kind: "json", value: {} };
    }
  }
  const data = await request.formData();
  const text = (key: string) => {
    const value = data.get(key);
    return typeof value === "string" ? value : undefined;
  };
  return {
    kind: "form",
    value: {
      event: text("event") ?? DISCOVERY_SLUG,
      start: text("start"),
      timezone: text("timezone"),
      name: text("name"),
      email: text("email"),
      company: text("company"),
      role: blank(text("role")),
      teamSize: blank(text("teamSize")),
      prompt: text("prompt"),
      privacyAccepted: text("privacy") === "yes",
      idempotencyKey: text("idempotencyKey"),
      turnstileToken: blank(text("cf-turnstile-response")),
    },
  };
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!result[key]) result[key] = issue.message;
  }
  return result;
}

function clientIp(request: Request): string | null {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  );
}

function blank(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function redirect(location: string): Response {
  return new Response(null, { status: 303, headers: { location } });
}

function bookingError(error: unknown): Response {
  if (error instanceof AppError) return appErrorResponse(error);
  if (error instanceof Error && error.name === "CalendarNotConnected") {
    return appErrorResponse(
      new AppError("integration_unavailable", "Online booking is paused for a moment. Please try again shortly."),
    );
  }
  console.error(error);
  return appErrorResponse(new AppError("integration_unavailable", "Booking is temporarily unavailable."));
}
