import { z } from "zod";

/** `.env.local` keeps unused keys as `KEY=`. Zod optional() only accepts undefined. */
function blankToUndefined(value: unknown): unknown {
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
}

const optionalText = z.preprocess(blankToUndefined, z.string().min(1).optional());
const optionalEmail = z.preprocess(blankToUndefined, z.string().email().optional());
const optionalUrl = z.preprocess(blankToUndefined, z.string().url().optional());

const serverEnvSchema = z.object({
  APP_URL: z.string().url(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  DATABASE_URL_UNPOOLED: optionalText,
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  BOOTSTRAP_OWNER_EMAIL: optionalEmail,
  TOKEN_ENCRYPTION_KEY: optionalText,
  TOKEN_ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),
  GOOGLE_CLIENT_ID: optionalText,
  GOOGLE_CLIENT_SECRET: optionalText,
  GOOGLE_REDIRECT_URI: optionalUrl,
  RESEND_API_KEY: optionalText,
  EMAIL_FROM: optionalText,
  EMAIL_REPLY_TO: optionalEmail,
  RESEND_WEBHOOK_SECRET: optionalText,
  EMAIL_DEV_REDIRECT: optionalEmail,
  VITE_TURNSTILE_SITE_KEY: optionalText,
  TURNSTILE_SECRET_KEY: optionalText,
  CRON_SECRET: z.preprocess(blankToUndefined, z.string().min(16).optional()),
  CLOUDINARY_CLOUD_NAME: optionalText,
  CLOUDINARY_API_KEY: optionalText,
  CLOUDINARY_API_SECRET: optionalText,
  CLOUDINARY_FOLDER: optionalText,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

/**
 * Parsed on first server use. The public site does not call this, so `pnpm dev`
 * still serves the marketing page before `.env.local` exists.
 */
export function getServerEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join(".") || issue.message);
    throw new Error(
      `Invalid server environment:\n${missing.map((item) => `- ${item}`).join("\n")}`,
    );
  }
  cached = parsed.data;
  return cached;
}

export function resetServerEnvForTests(): void {
  cached = undefined;
}

/** Working-hours slots without Google are a development aid. Production fails closed. */
export function allowUnverifiedSlots(env: ServerEnv = getServerEnv()): boolean {
  return env.NODE_ENV !== "production";
}

export function googleConfigured(env: ServerEnv = getServerEnv()): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI);
}

export function cloudinaryConfigured(env: ServerEnv = getServerEnv()): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME &&
      env.CLOUDINARY_API_KEY &&
      env.CLOUDINARY_API_SECRET &&
      env.CLOUDINARY_FOLDER,
  );
}
