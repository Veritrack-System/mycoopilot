import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { emailOTP } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";

import { getDb } from "../db/client";
import { account, session, user, verification } from "../db/schema";
import { getServerEnv } from "../env";
import { isSignupAllowed } from "../modules/identity/signup";
import { sendSignInCode } from "../modules/notifications/send";

type AuthInstance = ReturnType<typeof buildAuth>;

let cached: AuthInstance | undefined;

export function getAuth(): AuthInstance {
  if (!cached) cached = buildAuth();
  return cached;
}

function buildAuth() {
  const env = getServerEnv();
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: { enabled: false },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (nextUser) => {
            const email = nextUser.email.toLowerCase();
            if (!(await isSignupAllowed(email))) {
              throw new APIError("FORBIDDEN", {
                message: "An invitation is required to join COOPilot.",
              });
            }
            return { data: { ...nextUser, email } };
          },
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 60 * 10,
        storeOTP: "hashed",
        disableSignUp: false,
        sendVerificationOTP({ email, otp, type }) {
          if (type !== "sign-in") return Promise.resolve();
          const env = getServerEnv();
          // Thrown here, before the promise, so Better Auth does not swallow it.
          if (env.NODE_ENV === "production" && (!env.RESEND_API_KEY || !env.EMAIL_FROM)) {
            throw new APIError("INTERNAL_SERVER_ERROR", { message: "Email is not configured." });
          }
          return sendSignInCode(email, otp);
        },
      }),
      tanstackStartCookies(),
    ],
  });
}
