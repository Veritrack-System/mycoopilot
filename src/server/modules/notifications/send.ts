import { Resend } from "resend";

import { getServerEnv } from "../../env";
import { signInCodeEmail } from "./templates";

let client: Resend | undefined;

export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  idempotencyKey?: string;
}): Promise<{ id: string }> {
  const env = getServerEnv();
  const to =
    env.NODE_ENV !== "production" && env.EMAIL_DEV_REDIRECT ? env.EMAIL_DEV_REDIRECT : input.to;
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV === "production") {
      throw new Error("Email is not configured.");
    }
    console.info(`[email] to=${to} subject=${input.subject}\n${input.text}`);
    return { id: "console" };
  }

  client ??= new Resend(env.RESEND_API_KEY);
  const replyTo = input.replyTo ?? env.EMAIL_REPLY_TO;
  const result = await client.emails.send(
    {
      from: fromAddress(env.EMAIL_FROM),
      to,
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
      ...(replyTo ? { replyTo } : {}),
    },
    // Resend drops a repeat send with the same key, so a retried job cannot double-send.
    input.idempotencyKey ? { idempotencyKey: input.idempotencyKey.slice(0, 256) } : undefined,
  );
  if (result.error) throw new Error(result.error.message);
  return { id: result.data?.id ?? "sent" };
}

/** Resend accepts a bare address, and a named sender is what the inbox shows. */
function fromAddress(from: string): string {
  return from.includes("<") ? from : `COOPilot <${from}>`;
}

export async function sendSignInCode(email: string, otp: string): Promise<void> {
  const rendered = signInCodeEmail(otp);
  await sendEmail({ to: email, ...rendered });
}
