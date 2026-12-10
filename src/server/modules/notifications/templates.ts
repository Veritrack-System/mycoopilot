/**
 * COOPilot transactional email templates.
 *
 * One layout, one template per trigger. Every template returns subject, HTML and a
 * plain-text alternative. HTML is table-based with inline styles so it renders in
 * Gmail, Outlook and Apple Mail. Anything a visitor typed is escaped.
 *
 * Brand: Paper background, white card, Signal blue logo and pill button, Ink text.
 */
import { formatDay } from "@/lib/date-format";
import { CONTACT, SITE_URL } from "@/lib/site";
import { formatWhen, zoneLabel } from "@/lib/booking";

export type RenderedEmail = { subject: string; html: string; text: string };

const COLOR = {
  ink: "#111318",
  inkSoft: "#4a4f5a",
  muted: "#6b7180",
  paper: "#f5f3ee",
  mist: "#dde3ec",
  blue: "#315eeb",
  navy: "#14253d",
  white: "#ffffff",
};
const FONT = `'Eudoxus Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`;
// Images must load from a public origin, even when the email is sent from localhost.
const LOGO_URL = `${SITE_URL}/brand/coopilot-logo-blue.png`;

type Detail = { label: string; value: string; multiline?: boolean };

type LayoutInput = {
  preheader: string;
  eyebrow: string;
  heading: string;
  paragraphs: string[];
  details?: Detail[];
  button?: { label: string; href: string };
  links?: { label: string; href: string }[];
  note?: string;
  audience: "attendee" | "member";
  /** Replaces the default reason line in the footer. */
  footerReason?: string;
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function layout(input: LayoutInput): { html: string; text: string } {
  const paragraphs = input.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;font:400 15px/1.6 ${FONT};color:${COLOR.inkSoft};">${escapeHtml(paragraph)}</p>`,
    )
    .join("");

  const details = input.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border-top:1px solid ${COLOR.mist};">${input.details
        .map(
          (detail) => `<tr>
  <td style="padding:12px 16px 12px 0;border-bottom:1px solid ${COLOR.mist};width:132px;vertical-align:top;font:500 13px/1.5 ${FONT};color:${COLOR.muted};">${escapeHtml(detail.label)}</td>
  <td style="padding:12px 0;border-bottom:1px solid ${COLOR.mist};vertical-align:top;font:500 15px/1.5 ${FONT};color:${COLOR.ink};${detail.multiline ? "white-space:pre-wrap;" : ""}">${escapeHtml(detail.value)}</td>
</tr>`,
        )
        .join("")}</table>`
    : "";

  const button = input.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin:4px 0 22px;"><tr>
  <td align="center" valign="middle" bgcolor="${COLOR.blue}" style="border-radius:999px;background-color:${COLOR.blue};">
    <a class="cp-btn" href="${escapeHtml(input.button.href)}" target="_blank" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:14px;font-weight:600;line-height:20px;color:${COLOR.white};text-decoration:none;background-color:${COLOR.blue};border:1px solid ${COLOR.blue};border-radius:999px;">${escapeHtml(input.button.label)}</a>
  </td>
</tr></table>`
    : "";

  const links = input.links?.length
    ? `<p style="margin:0 0 16px;font:500 14px/1.6 ${FONT};color:${COLOR.inkSoft};">${input.links
        .map(
          (link) =>
            `<a href="${escapeHtml(link.href)}" style="color:${COLOR.blue};text-decoration:underline;">${escapeHtml(link.label)}</a>`,
        )
        .join(`<span style="color:${COLOR.mist};">&nbsp;&nbsp;|&nbsp;&nbsp;</span>`)}</p>`
    : "";

  const note = input.note
    ? `<p style="margin:8px 0 0;font:400 13px/1.6 ${FONT};color:${COLOR.muted};">${escapeHtml(input.note)}</p>`
    : "";

  const footerReason =
    input.footerReason ??
    (input.audience === "attendee"
      ? "You are receiving this because a discovery call was booked with this email address at mycoopilot.com."
      : "Sent to COOPilot team members who look after discovery calls.");
  const registration = CONTACT.registration ?? "";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(input.heading)}</title>
<style>
  a.cp-btn, a.cp-btn:link, a.cp-btn:visited { color:${COLOR.white} !important; text-decoration:none !important; }
</style>
</head>
<body style="margin:0;padding:0;background:${COLOR.paper};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLOR.paper};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td style="padding:0 4px 20px;">
      <img src="${LOGO_URL}" width="132" height="36" alt="COOPilot" style="display:block;border:0;height:36px;width:132px;">
    </td></tr>
    <tr><td style="background:${COLOR.white};border:1px solid ${COLOR.mist};border-radius:16px;padding:32px 28px;">
      <p style="margin:0 0 10px;font:600 12px/1 ${FONT};letter-spacing:0.06em;text-transform:uppercase;color:${COLOR.blue};">${escapeHtml(input.eyebrow)}</p>
      <h1 style="margin:0 0 16px;font:600 24px/1.25 ${FONT};letter-spacing:-0.01em;color:${COLOR.ink};">${escapeHtml(input.heading)}</h1>
      ${paragraphs}
      ${details}
      ${button}
      ${links}
      ${note}
    </td></tr>
    <tr><td style="padding:20px 4px 0;font:400 12px/1.6 ${FONT};color:${COLOR.muted};">
      <p style="margin:0 0 6px;">${escapeHtml(footerReason)}</p>
      <p style="margin:0;">${escapeHtml(registration)}</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;

  const textParts = [
    input.heading,
    "",
    ...input.paragraphs.flatMap((paragraph) => [paragraph, ""]),
    ...(input.details ?? []).map((detail) =>
      detail.multiline ? `${detail.label}:\n${detail.value}` : `${detail.label}: ${detail.value}`,
    ),
    ...(input.details?.length ? [""] : []),
    ...(input.button ? [`${input.button.label}: ${input.button.href}`] : []),
    ...(input.links ?? []).map((link) => `${link.label}: ${link.href}`),
    ...(input.note ? ["", input.note] : []),
    "",
    "--",
    "COOPilot",
    footerReason,
    registration,
  ];
  return { html, text: textParts.join("\n").trim() };
}

/* ── Shared booking facts ───────────────────────────────────────────────── */

export type BookingFacts = {
  reference: string;
  attendeeName: string;
  attendeeEmail: string;
  company: string | null;
  role: string | null;
  teamSize: string | null;
  prompt: string | null;
  start: string; // ISO
  end: string; // ISO
  attendeeTimezone: string;
  hostTimezone: string;
  durationMin: number;
  meetUrl: string | null;
  manageUrl: string | null;
  bookUrl: string;
};

function whenFor(facts: BookingFacts, zone: string): string {
  return `${formatWhen(facts.start, zone)} (${zoneLabel(zone)})`;
}

function shortWhen(iso: string, zone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

function attendeeDetails(facts: BookingFacts): Detail[] {
  return [
    { label: "When", value: whenFor(facts, facts.attendeeTimezone) },
    { label: "Length", value: `${facts.durationMin} minutes` },
    { label: "Where", value: facts.meetUrl ? "Google Meet (link below)" : "Google Meet" },
    { label: "Reference", value: facts.reference },
  ];
}

function intakeDetails(facts: BookingFacts): Detail[] {
  const rows: Detail[] = [
    { label: "Name", value: facts.attendeeName },
    { label: "Email", value: facts.attendeeEmail },
  ];
  if (facts.company) rows.push({ label: "Company", value: facts.company });
  if (facts.role) rows.push({ label: "Role", value: facts.role });
  if (facts.teamSize) rows.push({ label: "Team size", value: facts.teamSize });
  if (facts.prompt) rows.push({ label: "What to look at", value: facts.prompt, multiline: true });
  return rows;
}

function hostWhen(facts: BookingFacts): Detail[] {
  const rows: Detail[] = [{ label: "When", value: whenFor(facts, facts.hostTimezone) }];
  if (facts.attendeeTimezone !== facts.hostTimezone) {
    rows.push({ label: "Their time", value: whenFor(facts, facts.attendeeTimezone) });
  }
  rows.push({ label: "Reference", value: facts.reference });
  return rows;
}

function manageLinks(facts: BookingFacts): { label: string; href: string }[] {
  return facts.manageUrl
    ? [
        { label: "Reschedule", href: `${facts.manageUrl}?action=reschedule` },
        { label: "Cancel", href: `${facts.manageUrl}?action=cancel` },
      ]
    : [];
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/* ── Attendee emails ────────────────────────────────────────────────────── */

export function bookingConfirmedEmail(facts: BookingFacts): RenderedEmail {
  const content = layout({
    audience: "attendee",
    preheader: `Your call is booked for ${whenFor(facts, facts.attendeeTimezone)}.`,
    eyebrow: "Discovery call confirmed",
    heading: `You're booked, ${firstName(facts.attendeeName)}.`,
    paragraphs: [
      "Thanks for booking a discovery call with COOPilot. You describe what is breaking, and we tell you what we would look at first.",
      "A Google Calendar invitation is on its way separately. Accept it to keep the call in your calendar.",
    ],
    details: attendeeDetails(facts),
    ...(facts.meetUrl ? { button: { label: "Join with Google Meet", href: facts.meetUrl } } : {}),
    links: manageLinks(facts),
    note: "Need to change something? Use the links above. Just reply to this email if you have a question.",
  });
  return {
    subject: `Confirmed: discovery call on ${shortWhen(facts.start, facts.attendeeTimezone)}`,
    ...content,
  };
}

export function bookingReminderEmail(facts: BookingFacts, offsetMin: number): RenderedEmail {
  const lead = offsetMin >= 120 ? "tomorrow" : "in an hour";
  const content = layout({
    audience: "attendee",
    preheader: `Your COOPilot discovery call starts ${lead}.`,
    eyebrow: "Reminder",
    heading: `Your call is ${lead}.`,
    paragraphs: [
      `Just a reminder of your discovery call with COOPilot, ${firstName(facts.attendeeName)}.`,
      "Bring the one or two things that are taking up most of your time. That is the best place to start.",
    ],
    details: attendeeDetails(facts),
    ...(facts.meetUrl ? { button: { label: "Join with Google Meet", href: facts.meetUrl } } : {}),
    links: manageLinks(facts),
  });
  return {
    subject:
      offsetMin >= 120
        ? `Reminder: discovery call tomorrow at ${shortWhen(facts.start, facts.attendeeTimezone).split(", ").pop()}`
        : "Starting soon: your COOPilot discovery call",
    ...content,
  };
}

export function bookingRescheduledEmail(
  facts: BookingFacts,
  previousStart: string,
  by: "attendee" | "host",
): RenderedEmail {
  const content = layout({
    audience: "attendee",
    preheader: `New time: ${whenFor(facts, facts.attendeeTimezone)}.`,
    eyebrow: "Discovery call moved",
    heading: "Your call has a new time.",
    paragraphs: [
      by === "host"
        ? "COOPilot needed to move your discovery call. The new time is below."
        : "Your discovery call has been moved. The new time is below.",
      `It was previously ${whenFor({ ...facts, start: previousStart }, facts.attendeeTimezone)}. The calendar invitation has been updated.`,
    ],
    details: attendeeDetails(facts),
    ...(facts.meetUrl ? { button: { label: "Join with Google Meet", href: facts.meetUrl } } : {}),
    links: manageLinks(facts),
  });
  return {
    subject: `New time: discovery call on ${shortWhen(facts.start, facts.attendeeTimezone)}`,
    ...content,
  };
}

export function bookingCancelledEmail(
  facts: BookingFacts,
  by: "attendee" | "host" | "admin",
): RenderedEmail {
  const content = layout({
    audience: "attendee",
    preheader: "Your COOPilot discovery call has been cancelled.",
    eyebrow: "Discovery call cancelled",
    heading: "Your call has been cancelled.",
    paragraphs: [
      by === "attendee"
        ? `Your discovery call on ${whenFor(facts, facts.attendeeTimezone)} has been cancelled, as requested.`
        : `We're sorry. COOPilot had to cancel your discovery call on ${whenFor(facts, facts.attendeeTimezone)}.`,
      "If you would still like to talk, choose a new time whenever suits you.",
    ],
    button: { label: "Book a new time", href: facts.bookUrl },
    note: `Reference ${facts.reference}`,
  });
  return { subject: "Cancelled: your COOPilot discovery call", ...content };
}

export function bookingFailedEmail(facts: BookingFacts): RenderedEmail {
  const content = layout({
    audience: "attendee",
    preheader: "We couldn't confirm the time you chose.",
    eyebrow: "Discovery call",
    heading: "We couldn't confirm that time.",
    paragraphs: [
      `Sorry, ${firstName(facts.attendeeName)}. Something went wrong while we were adding your call on ${whenFor(facts, facts.attendeeTimezone)} to our calendar, so it has not been booked.`,
      "Please choose another time. It only takes a moment.",
    ],
    button: { label: "Choose another time", href: facts.bookUrl },
    note: `Reference ${facts.reference}. Reply to this email if it keeps happening.`,
  });
  return { subject: "We couldn't confirm your discovery call", ...content };
}

export function bookingExistingEmail(facts: BookingFacts): RenderedEmail {
  const content = layout({
    audience: "attendee",
    preheader: `Your call is on ${whenFor(facts, facts.attendeeTimezone)}.`,
    eyebrow: "Your discovery call",
    heading: "You already have a call booked.",
    paragraphs: [
      "Someone tried to book another discovery call with this email address. You can only have one upcoming call at a time, so here are the details of the one you already have.",
      "Want a different time? Reschedule it below.",
    ],
    details: attendeeDetails(facts),
    ...(facts.manageUrl
      ? { button: { label: "Reschedule or cancel", href: facts.manageUrl } }
      : {}),
    note: "If this wasn't you, you can ignore this email.",
  });
  return { subject: "Your upcoming COOPilot discovery call", ...content };
}

/* ── Team emails ────────────────────────────────────────────────────────── */

export function hostNewBookingEmail(facts: BookingFacts): RenderedEmail {
  const content = layout({
    audience: "member",
    preheader: `${facts.attendeeName}${facts.company ? `, ${facts.company}` : ""}, ${shortWhen(facts.start, facts.hostTimezone)}.`,
    eyebrow: "New discovery call",
    heading: `${facts.attendeeName}${facts.company ? ` from ${facts.company}` : ""} booked a call.`,
    paragraphs: ["Here is what they told us when they booked."],
    details: [...hostWhen(facts), ...intakeDetails(facts)],
    ...(facts.meetUrl ? { button: { label: "Join with Google Meet", href: facts.meetUrl } } : {}),
    note: "The event is already in the host calendar. Reply to this email to write to the client directly.",
  });
  return {
    subject: `New discovery call: ${facts.attendeeName}${facts.company ? `, ${facts.company}` : ""} (${shortWhen(facts.start, facts.hostTimezone)})`,
    ...content,
  };
}

export function hostRescheduledEmail(
  facts: BookingFacts,
  previousStart: string,
  by: "attendee" | "host",
): RenderedEmail {
  const content = layout({
    audience: "member",
    preheader: `${facts.attendeeName} is now on ${shortWhen(facts.start, facts.hostTimezone)}.`,
    eyebrow: "Discovery call moved",
    heading:
      by === "host"
        ? `${facts.attendeeName}'s call was moved in the calendar.`
        : `${facts.attendeeName} moved their call.`,
    paragraphs: [
      `It was ${whenFor({ ...facts, start: previousStart }, facts.hostTimezone)}.`,
    ],
    details: [...hostWhen(facts), ...intakeDetails(facts)],
    ...(facts.meetUrl ? { button: { label: "Join with Google Meet", href: facts.meetUrl } } : {}),
  });
  return {
    subject: `Moved: ${facts.attendeeName} to ${shortWhen(facts.start, facts.hostTimezone)}`,
    ...content,
  };
}

export function hostCancelledEmail(
  facts: BookingFacts,
  by: "attendee" | "host" | "admin",
  reason: string | null,
): RenderedEmail {
  const details: Detail[] = [...hostWhen(facts), { label: "Name", value: facts.attendeeName }];
  if (facts.company) details.push({ label: "Company", value: facts.company });
  if (reason) details.push({ label: "Reason", value: reason, multiline: true });
  const content = layout({
    audience: "member",
    preheader: `${facts.attendeeName}, ${shortWhen(facts.start, facts.hostTimezone)}.`,
    eyebrow: "Discovery call cancelled",
    heading:
      by === "attendee"
        ? `${facts.attendeeName} cancelled their call.`
        : `${facts.attendeeName}'s call was cancelled.`,
    paragraphs: [
      by === "host"
        ? "The event was removed from the host calendar, so the booking has been cancelled and the client told."
        : "The time is free again and the calendar event has been removed.",
    ],
    details,
  });
  return {
    subject: `Cancelled: ${facts.attendeeName} (${shortWhen(facts.start, facts.hostTimezone)})`,
    ...content,
  };
}

export function hostAlertEmail(input: {
  heading: string;
  paragraphs: string[];
  facts?: BookingFacts;
}): RenderedEmail {
  const content = layout({
    audience: "member",
    preheader: input.heading,
    eyebrow: "Needs attention",
    heading: input.heading,
    paragraphs: input.paragraphs,
    ...(input.facts ? { details: [...hostWhen(input.facts), ...intakeDetails(input.facts)] } : {}),
  });
  return { subject: `Action needed: ${input.heading}`, ...content };
}

/** A heads-up for the host that needs no action (e.g. the guest accepted the invite). */
export function hostNoticeEmail(input: {
  heading: string;
  paragraphs: string[];
  facts?: BookingFacts;
}): RenderedEmail {
  const content = layout({
    audience: "member",
    preheader: input.heading,
    eyebrow: "Booking update",
    heading: input.heading,
    paragraphs: input.paragraphs,
    ...(input.facts ? { details: [...hostWhen(input.facts), ...intakeDetails(input.facts)] } : {}),
  });
  return { subject: input.heading, ...content };
}

/* ── Account emails ─────────────────────────────────────────────────────── */

export function testInboxEmail(name: string): RenderedEmail {
  const content = layout({
    audience: "member",
    preheader: "This is a test from COOPilot.",
    eyebrow: "Email",
    heading: "COOPilot can send email",
    paragraphs: [`Hello ${name}. If you can read this, email from the workspace is working.`],
  });
  return { subject: "Test email from COOPilot", ...content };
}

export function invitationEmail(input: {
  orgName: string;
  inviterName: string;
  roleNames: string[];
  url: string;
  expiresAt: Date;
}): RenderedEmail {
  const roles = input.roleNames.length > 0 ? input.roleNames.join(", ") : "Member";
  const expires = formatDay(input.expiresAt, "UTC", { year: true });
  const content = layout({
    audience: "member",
    footerReason: "You received this because someone invited this email address to COOPilot.",
    preheader: `${input.inviterName} invited you to ${input.orgName}.`,
    eyebrow: "Invitation",
    heading: "You're invited",
    paragraphs: [
      `${input.inviterName} invited you to join ${input.orgName} as ${roles}.`,
      "Open the link and sign in with this same email address. That adds you to the workspace.",
    ],
    details: [{ label: "Expires", value: expires }],
    button: { label: "Accept invitation", href: input.url },
    note: "If you weren't expecting this, you can ignore the email. The link stops working after it expires.",
  });
  return { subject: "You're invited to COOPilot", ...content };
}

export function signInCodeEmail(code: string): RenderedEmail {
  const content = layout({
    audience: "member",
    preheader: `Your sign-in code is ${code}.`,
    eyebrow: "Sign in",
    heading: "Your COOPilot sign-in code",
    paragraphs: ["Enter this code to sign in. It expires in 10 minutes."],
    details: [{ label: "Code", value: code }],
    note: "If you didn't try to sign in, you can ignore this email.",
  });
  return { subject: `${code} is your COOPilot sign-in code`, ...content };
}
