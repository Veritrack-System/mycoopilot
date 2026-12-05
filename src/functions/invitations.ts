import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Public: the sign-in page looks up an invite link. Never returns the token. */
export const previewInvite = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ token: z.string().min(20).max(200) }).parse(input))
  .handler(async ({ data }) => {
    const { previewInvitation } = await import("@/server/modules/identity/invitations");
    return previewInvitation(data.token);
  });
