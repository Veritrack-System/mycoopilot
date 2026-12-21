import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import {
  browserTimeZone,
  formatAppointmentWhen,
  formatLongDate,
  groupStarts,
  todayKey,
  zoneLabel,
  type SlotsResult,
} from "@/lib/booking";
import { AppointmentFacts } from "./AppointmentFacts";
import { TeamSizeSelect } from "./TeamSizeSelect";
import { SlotPicker } from "./SlotPicker";
import { SLOTS_QUERY_ROOT, slotsQuery } from "./queries";
import { Turnstile, TURNSTILE_SITE_KEY, type TurnstileHandle } from "./Turnstile";
import { track } from "@/lib/analytics/collector";
import { PRIVACY_HREF } from "@/lib/site";

type FieldErrors = Partial<Record<"name" | "email" | "company" | "prompt" | "form", string>>;

type ApiError = {
  code?: string;
  reason?: string;
  message?: string;
  fieldErrors?: Record<string, string>;
};

const RETURN_MESSAGES: Record<string, string> = {
  slot_taken: "That time was just taken. Choose another one.",
  day_full: "That day has just filled up. Choose another day.",
  already_booked:
    "This email already has an upcoming discovery call. We've emailed you its details so you can reschedule or cancel it.",
  stale_form: "This form was already used. Choose a time to book again.",
  rate_limited: "Too many booking attempts. Try again in an hour.",
  validation: "Check the form and try again.",
  turnstile: "The security check didn't finish. Please try again.",
};

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function BookingFlow({
  initial,
  initialDate,
  initialTimezone,
  returnedError,
  formKey,
}: {
  initial: SlotsResult | null;
  initialDate?: string;
  initialTimezone?: string;
  returnedError?: string;
  formKey: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const query = useQuery({ ...slotsQuery(), ...(initial ? { initialData: initial } : {}) });
  const result = query.data;
  const slots = result?.ok ? result.slots : null;

  const [timezone, setTimezone] = useState(
    initialTimezone ?? slots?.hostTimezone ?? "Europe/London",
  );
  const [date, setDate] = useState(initialDate ?? "");
  const [start, setStart] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState(
    returnedError ? (RETURN_MESSAGES[returnedError] ?? RETURN_MESSAGES["validation"]) : "",
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [idempotencyKey, setIdempotencyKey] = useState(formKey);
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstile = useRef<TurnstileHandle>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const formStarted = useRef(false);

  useEffect(() => {
    track("booking_opened", { mode: "page" });
  }, []);

  // After hydration, show times in the visitor's own zone unless the link fixed one.
  useEffect(() => {
    if (!initialTimezone) setTimezone((zone) => browserTimeZone(zone));
  }, [initialTimezone]);

  // A different time is a different booking attempt; retries of one attempt reuse the key.
  useEffect(() => {
    if (start) setIdempotencyKey(newKey());
  }, [start]);

  const days = useMemo(() => (slots ? groupStarts(slots.starts, timezone) : []), [slots, timezone]);
  const selectedDate =
    date && days.some((day) => day.date === date)
      ? date
      : (days[0]?.date ?? (date || todayKey(timezone)));
  const durationMin = slots?.event.durationMin ?? 30;
  const chosenEnd = start ? new Date(Date.parse(start) + durationMin * 60_000).toISOString() : "";
  const chosenWhen = start && chosenEnd ? formatAppointmentWhen(start, chosenEnd, timezone) : "";

  function changeZone(next: string) {
    setTimezone(next);
    // Keep the chosen instant; it may now fall on a different calendar day.
    if (start) setDate(todayKey(next, new Date(start)));
  }

  function continueToDetails() {
    if (!start) return;
    setStep(2);
    setNotice("");
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      document.getElementById("booking-name")?.focus({ preventScroll: true });
    });
  }

  function backToTimes(message?: string) {
    setStep(1);
    if (message) setNotice(message);
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== 2 || pending || !start) return;
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const local: FieldErrors = {};
    if (!text("name")) local.name = "Enter your name.";
    if (!/^\S+@\S+\.\S+$/.test(text("email"))) local.email = "Enter a valid email address.";
    if (!text("company")) local.company = "Enter your company.";
    if (!text("prompt")) local.prompt = "Tell us briefly what is going on.";
    setErrors(local);
    if (Object.keys(local).length > 0) {
      focusFirstError(local);
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setErrors({
        form: "One moment, we're running a quick security check. Try again in a second.",
      });
      return;
    }

    setPending(true);
    setNotice("");
    track("booking_submitted");
    try {
      const response = await fetch("/api/booking", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          event: slots?.event.slug,
          start,
          timezone,
          name: text("name"),
          email: text("email"),
          company: text("company"),
          role: text("role") || undefined,
          teamSize: text("teamSize") || undefined,
          prompt: text("prompt"),
          privacyAccepted: true,
          idempotencyKey,
          ...(turnstileToken ? { turnstileToken } : {}),
        }),
      });
      if (response.status === 201) {
        const created = (await response.json()) as { manageToken: string };
        void queryClient.invalidateQueries({ queryKey: SLOTS_QUERY_ROOT });
        await navigate({
          to: "/book/manage/$token",
          params: { token: created.manageToken },
          search: { new: "1" },
        });
        return;
      }
      const failure = (await response.json().catch(() => ({}))) as ApiError;
      turnstile.current?.reset();
      if (failure.reason === "slot_taken" || failure.reason === "day_full") {
        setStart("");
        await queryClient.invalidateQueries({ queryKey: SLOTS_QUERY_ROOT });
        backToTimes(RETURN_MESSAGES[failure.reason]);
      } else if (failure.reason === "stale_form") {
        setIdempotencyKey(newKey());
        setErrors({ form: "Something changed since you opened this page. Please submit again." });
      } else if (failure.fieldErrors) {
        const mapped: FieldErrors = { ...failure.fieldErrors, form: failure.message ?? "" };
        setErrors(mapped);
        focusFirstError(mapped);
      } else {
        setErrors({
          form: failure.message ?? "Booking is temporarily unavailable. Please try again.",
        });
      }
    } catch {
      // Network trouble: keep the same key so a retry cannot create a second booking.
      setErrors({
        form: "We couldn't reach the booking service. Check your connection and try again.",
      });
    } finally {
      setPending(false);
    }
  }

  function focusFirstError(found: FieldErrors) {
    const order = ["name", "email", "company", "prompt"] as const;
    const first = order.find((key) => found[key]);
    if (!first) return;
    const id = `booking-${first}`;
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }

  const pickerStatus = !result
    ? query.isError
      ? "error"
      : "loading"
    : result.ok
      ? "ready"
      : "error";

  return (
    <>
      <div className="cp-book__intro">
        <p className="cp-book__eyebrow">Discovery call</p>
        <h1>{step === 2 ? "Your details." : "Choose a time."}</h1>
        <p className="cp-book__lead">
          {step === 1
            ? "Times are shown in your time zone."
            : "A few details so the call is useful from the first minute."}
        </p>
        <ol className="cp-book__steps" aria-label="Booking progress">
          <li
            aria-current={step === 1 ? "step" : undefined}
            data-state={step === 2 ? "complete" : undefined}
          >
            <span className="cp-book__step-index">01</span>
            Time
          </li>
          <li
            className="cp-book__step-rule"
            aria-hidden="true"
            data-state={step === 2 ? "complete" : undefined}
          >
            —
          </li>
          <li aria-current={step === 2 ? "step" : undefined}>
            <span className="cp-book__step-index">02</span>
            Details
          </li>
        </ol>
        {notice ? (
          <p className="cp-book__error" role="alert">
            {notice}
          </p>
        ) : null}
        {slots && !slots.verified ? (
          <p className="cp-book__note cp-book__dev-note">
            Development: the host calendar is not connected, so these times only follow working
            hours.
          </p>
        ) : null}
      </div>

      <noscript>
        <style>
          {
            ".cp-book__details[hidden]{display:grid !important}.cp-book__continue{display:none !important}"
          }
        </style>
      </noscript>
      <form
        ref={formRef}
        className="cp-book__form"
        method="post"
        action="/api/booking"
        onSubmit={onSubmit}
        onFocusCapture={() => {
          if (step !== 2 || formStarted.current) return;
          formStarted.current = true;
          track("booking_form_started");
        }}
        noValidate
      >
        <input type="hidden" name="event" value={slots?.event.slug ?? "discovery-call"} />
        <input type="hidden" name="timezone" value={timezone} />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

        <SlotPicker
          hidden={step !== 1}
          days={days}
          status={pickerStatus}
          {...(result && !result.ok ? { message: result.message } : {})}
          onRetry={() => void query.refetch()}
          timezone={timezone}
          onTimezone={changeZone}
          date={selectedDate}
          onDate={(next) => {
            setDate(next);
            setStart("");
            track("booking_date_selected");
          }}
          value={start}
          onChange={(next) => {
            setStart(next);
            track("booking_slot_selected");
          }}
          footer={
            <div className="cp-book__summary">
              <p>
                <strong>{chosenWhen || formatLongDate(selectedDate)}</strong>
                <span>
                  {chosenWhen
                    ? `${durationMin} min · ${zoneLabel(timezone)} time`
                    : `Select a time · ${durationMin} min`}
                </span>
              </p>
              <button
                className="cp-btn cp-btn--on-light cp-book__continue"
                type="button"
                disabled={!start}
                onClick={continueToDetails}
              >
                Continue
              </button>
            </div>
          }
        />

        <div className="cp-book__details" id="booking-details" hidden={step !== 2}>
          {start && chosenEnd ? (
            <AppointmentFacts
              start={start}
              end={chosenEnd}
              durationMin={durationMin}
              timezone={timezone}
            >
              <button type="button" className="cp-book__back" onClick={() => backToTimes()}>
                Change time
              </button>
            </AppointmentFacts>
          ) : null}
          <div className="cp-book__fields">
            <div className="cp-book__row">
              <Field id="booking-name" label="Full name" error={errors.name}>
                <input
                  id="booking-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  maxLength={120}
                  {...invalid(errors.name, "booking-name")}
                />
              </Field>
              <Field id="booking-email" label="Work email" error={errors.email}>
                <input
                  id="booking-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  maxLength={200}
                  {...invalid(errors.email, "booking-email")}
                />
              </Field>
            </div>
            <div className="cp-book__row">
              <Field id="booking-company" label="Company" error={errors.company}>
                <input
                  id="booking-company"
                  name="company"
                  type="text"
                  autoComplete="organization"
                  required
                  maxLength={160}
                  {...invalid(errors.company, "booking-company")}
                />
              </Field>
              <Field id="booking-role" label="Your role" optional>
                <input
                  id="booking-role"
                  name="role"
                  type="text"
                  autoComplete="organization-title"
                  maxLength={120}
                />
              </Field>
            </div>
            <div className="cp-book__row">
              <Field id="booking-team" label="Team size" optional>
                <TeamSizeSelect />
              </Field>
            </div>
            <Field
              id="booking-prompt"
              label="What's prompting the call?"
              hint="A short note is great."
              error={errors.prompt}
            >
              <textarea
                id="booking-prompt"
                name="prompt"
                required
                maxLength={1000}
                aria-describedby={
                  errors.prompt ? "booking-prompt-hint booking-prompt-error" : "booking-prompt-hint"
                }
                {...(errors.prompt ? { "aria-invalid": true } : {})}
              />
            </Field>
            {/* Draft 2 review: no consent checkbox. The details are used to arrange the call the
                visitor asked for, so the privacy notice is shown instead (below the button). The
                hidden field records that the notice was shown, for the no-JavaScript form too. */}
            <input type="hidden" name="privacy" value="yes" />
            {step === 2 ? <Turnstile ref={turnstile} onToken={setTurnstileToken} /> : null}
            {errors.form ? (
              <p className="cp-book__error cp-book__form-error" role="alert">
                {errors.form}
              </p>
            ) : null}
            <button
              className="cp-btn cp-btn--on-light cp-book__submit"
              type="submit"
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Booking your call…" : "Book this time"}
            </button>
            <p className="cp-book__note cp-book__fineprint">
              You’ll receive a confirmation email and calendar invite immediately.
            </p>
            <p className="cp-book__note cp-book__fineprint">
              By booking you agree to our{" "}
              <a href={PRIVACY_HREF} target="_blank" rel="noopener">
                privacy policy
              </a>
              .
            </p>
          </div>
        </div>
      </form>
    </>
  );
}

function Field({
  id,
  label,
  hint,
  optional,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  optional?: boolean;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className="cp-book__field">
      <label htmlFor={id}>
        {label}
        {optional ? <span className="cp-book__optional"> (optional)</span> : null}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="cp-book__hint">
          {hint}
        </p>
      ) : null}
      {children}
      {error ? (
        <p id={`${id}-error`} className="cp-book__field-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function invalid(error: string | undefined, id: string) {
  return error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};
}
