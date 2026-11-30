import { Resend } from "resend";

import { getServerEnv } from "../../env";

export async function sendEmail(input: {
  to: string;
  subject: string;
  text: string;
}): Promise<{ id: string }> {
  const env = getServerEnv();
  const to =
    env.NODE_ENV !== "production" && env.EMAIL_DEV_REDIRECT ? env.EMAIL_DEV_REDIRECT : input.to;
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    console.info(`[email] to=${to} subject=${input.subject}\n${input.text}`);
    return { id: "console" };
  }

  const resend = new Resend(env.RESEND_API_KEY);
  const replyTo = env.EMAIL_REPLY_TO;
  const result = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject: input.subject,
    text: input.text,
    ...(replyTo ? { replyTo } : {}),
  });
  if (result.error) throw new Error(result.error.message);
  return { id: result.data?.id ?? "sent" };
}

export async function sendSignInCode(email: string, otp: string): Promise<void> {
  await sendEmail({
    to: email,
    subject: "Your COOPilot sign-in code",
    text: `Your COOPilot sign-in code is ${otp}. It expires in 10 minutes.`,
  });
}
