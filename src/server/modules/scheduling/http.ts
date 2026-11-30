import { z } from "zod";

import { DISCOVERY_SLUG } from "@/lib/booking";
import { AppError, appErrorResponse } from "../../lib/errors";
import { createBookingInput, createPublicBooking } from "./create-booking";
import { loadPublicSlots } from "./availability";

const slotsQuery = z.object({
  event: z.string().min(1).default(DISCOVERY_SLUG),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tz: z.string().min(1),
});

export async function handleSlots(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);
    const parsed = slotsQuery.safeParse({
      event: url.searchParams.get("event") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      tz: url.searchParams.get("tz") ?? undefined,
    });
    if (!parsed.success) throw new AppError("validation", "Check the date range and time zone.");
    return Response.json(await loadPublicSlots(parsed.data));
  } catch (error) {
    return bookingError(error);
  }
}

export async function handleCreateBooking(request: Request): Promise<Response> {
  const form = await readBookingInput(request);
  try {
    const parsed = createBookingInput.safeParse(form.value);
    if (!parsed.success) throw new AppError("validation", "Check the form and try again.");
    const created = await createPublicBooking(parsed.data);
    if (form.kind === "form") {
      return redirect(`/book/manage/${created.manageToken}`);
    }
    return Response.json(
      {
        status: created.status,
        reference: created.reference,
        start: created.start,
        end: created.end,
        timezone: created.timezone,
        meetUrl: created.meetUrl,
        manageUrl: `/book/manage/${created.manageToken}`,
      },
      { status: 201 },
    );
  } catch (error) {
    if (!(error instanceof AppError)) console.error(error);
    if (form.kind === "form") {
      const code = error instanceof AppError ? errorCode(error) : "unavailable";
      const params = new URLSearchParams();
      if (typeof form.value["timezone"] === "string") params.set("tz", form.value["timezone"]);
      if (typeof form.value["date"] === "string") params.set("date", form.value["date"]);
      params.set("error", code);
      return redirect(`/book?${params.toString()}`);
    }
    return bookingError(error);
  }
}

function errorCode(error: AppError): string {
  if (error.code === "conflict") return "taken";
  if (error.code === "rate_limited") return "rate";
  if (error.code === "validation") return "invalid";
  return "unavailable";
}

async function readBookingInput(request: Request): Promise<{
  kind: "json" | "form";
  value: Record<string, unknown>;
}> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await request.json()) as Record<string, unknown>;
    return { kind: "json", value: body };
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
      date: text("date"),
      name: text("name"),
      email: text("email"),
      company: text("company"),
      role: blank(text("role")),
      teamSize: blank(text("teamSize")),
      prompt: text("prompt"),
      privacyAccepted: text("privacy") === "yes" ? true : false,
      idempotencyKey: text("idempotencyKey"),
    },
  };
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
      new AppError("integration_unavailable", "Booking is not available until the calendar is connected."),
    );
  }
  console.error(error);
  return appErrorResponse(new AppError("integration_unavailable", "Booking is temporarily unavailable."));
}
