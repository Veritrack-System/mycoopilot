import { getServerEnv } from "../env";
import { AppError } from "../lib/errors";

/**
 * Verifies a Cloudflare Turnstile token. Skipped when TURNSTILE_SECRET_KEY is not set
 * (local development without keys). The documented test keys always pass.
 */
export async function verifyTurnstile(token: string | undefined, ip: string | null): Promise<void> {
  const secret = getServerEnv().TURNSTILE_SECRET_KEY;
  if (!secret) return;
  if (!token) {
    throw new AppError("validation", "Please wait for the security check to finish, then try again.", undefined, "turnstile");
  }
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);
  let ok = false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5_000),
    });
    const result = (await response.json()) as { success?: boolean };
    ok = result.success === true;
  } catch {
    throw new AppError("integration_unavailable", "The security check could not be reached. Try again.");
  }
  if (!ok) {
    throw new AppError("validation", "The security check failed. Refresh the page and try again.", undefined, "turnstile");
  }
}
