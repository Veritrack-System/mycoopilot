import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Alert, AlertDescription } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { adminSessionQuery } from "@/functions/admin-context";
import { previewInvite } from "@/functions/invitations";
import { authClient } from "@/lib/auth-client";

const RESEND_SECONDS = 30;

const searchSchema = z.object({
  next: z
    .string()
    .refine((value) => value.startsWith("/admin") && !value.startsWith("//"))
    .optional()
    .catch(undefined),
  invite: z.string().min(20).max(200).optional().catch(undefined),
});

export const Route = createFileRoute("/admin/sign-in")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({ invite: search.invite }),
  loader: async ({ deps }) => {
    if (!deps.invite) return { invite: null };
    return {
      invite: await previewInvite({ data: { token: deps.invite } }).catch(() => ({ status: "missing" as const })),
    };
  },
  staticData: { adminTitle: "Sign in" },
  component: SignInPage,
});

function SignInPage() {
  const { next } = Route.useSearch();
  const { invite } = Route.useLoaderData();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const emailId = useId();
  const [step, setStep] = useState<"email" | "code">("email");
  const invited = invite?.status === "pending";
  const [email, setEmail] = useState(invited && "email" in invite ? invite.email : "");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setPending(true);
    setError("");
    const { error: failed } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
    setPending(false);
    if (failed) {
      setError(failed.message ?? "We couldn't send a code. Try again.");
      return;
    }
    if (step === "code") toast.success("New code sent");
    setStep("code");
    setCode("");
    setCooldown(RESEND_SECONDS);
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (code.length !== 6) return;
    setPending(true);
    setError("");
    const { error: failed } = await authClient.signIn.emailOtp({ email, otp: code });
    if (failed) {
      setPending(false);
      setError(failed.message ?? "That code didn't work. Check it or send a new one.");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: adminSessionQuery.queryKey });
    await navigate({ to: next ?? "/admin" });
  }

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <img src="/brand/coopilot-logo-blue.png" alt="COOPilot" className="h-7 w-auto self-center" />
        <Card>
          <CardHeader>
            <CardTitle>{invited ? "You've been invited to COOPilot" : "Sign in"}</CardTitle>
            <CardDescription>
              {invite?.status === "expired"
                ? "This invitation has expired. Ask for a new one."
                : step === "email"
                  ? "We'll email you a 6-digit code."
                  : `Enter the code we sent to ${email}.`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {invite?.status === "expired" ? null : step === "email" ? (
              <form className="flex flex-col gap-4" onSubmit={sendCode}>
                <div className="flex flex-col gap-2">
                  <Label htmlFor={emailId}>Work email</Label>
                  <Input
                    id={emailId}
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    readOnly={invited}
                    onChange={(event) => setEmail(event.target.value.trim())}
                  />
                </div>
                {error ? <FormError message={error} /> : null}
                <Button type="submit" className="w-full" disabled={pending || !email}>
                  {pending ? "Sending…" : "Email me a code"}
                </Button>
              </form>
            ) : (
              <form className="flex flex-col gap-4" onSubmit={verify}>
                <InputOTP
                  maxLength={6}
                  value={code}
                  onChange={setCode}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  aria-label="6-digit code"
                  autoFocus
                >
                  <InputOTPGroup>
                    {Array.from({ length: 6 }, (_, index) => (
                      <InputOTPSlot key={index} index={index} />
                    ))}
                  </InputOTPGroup>
                </InputOTP>
                {error ? <FormError message={error} /> : null}
                <Button type="submit" className="w-full" disabled={pending || code.length !== 6}>
                  {pending ? "Signing in…" : "Sign in"}
                </Button>
                <div className="flex items-center justify-between gap-2">
                  <Button type="button" variant="link" size="sm" onClick={() => setStep("email")}>
                    Use a different email
                  </Button>
                  <Button type="button" variant="link" size="sm" disabled={cooldown > 0 || pending} onClick={() => void sendCode()}>
                    {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
          <CardFooter>
            <p className="text-xs text-muted-foreground">Access is by invitation only.</p>
          </CardFooter>
        </Card>
      </div>
    </main>
  );
}

function FormError({ message }: { message: string }) {
  return (
    <Alert
      variant="destructive"
      className="animate-in fade-in-0 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none"
    >
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
