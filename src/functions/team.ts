import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

const page = z.number().int().min(1).default(1);
const idInput = z.object({ id: z.string().uuid() });

export const listMembers = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z.object({ q: z.string().max(100).optional(), status: z.enum(["active", "disabled"]).optional(), page }).parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { listMembers: list } = await import("@/server/modules/admin/team");
    return list(context.actor, data);
  });

export const listInvitations = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z
      .object({ status: z.enum(["pending", "expired", "revoked", "accepted"]).optional(), page })
      .parse(input ?? {}),
  )
  .handler(async ({ context, data }) => {
    const { listInvitations: list } = await import("@/server/modules/admin/team");
    return list(context.actor, data);
  });

export const roleChoices = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { roleChoices: choices } = await import("@/server/modules/admin/team");
    return choices(context.actor);
  });

export const inviteMember = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z.object({ email: z.string().trim().email().max(200), roleIds: z.array(z.string().uuid()).min(1) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { inviteMember: invite } = await import("@/server/modules/admin/team");
    return invite(context.actor, data);
  });

export const resendInvite = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => idInput.parse(input))
  .handler(async ({ context, data }) => {
    const { resendInvite: resend } = await import("@/server/modules/admin/team");
    return resend(context.actor, data.id);
  });

export const revokeInvite = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => idInput.parse(input))
  .handler(async ({ context, data }) => {
    const { revokeInvite: revoke } = await import("@/server/modules/admin/team");
    return revoke(context.actor, data.id);
  });

export const setMemberRoles = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z.object({ membershipId: z.string().uuid(), roleIds: z.array(z.string().uuid()) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { setMemberRoles: set } = await import("@/server/modules/admin/team");
    return set(context.actor, data);
  });

export const disableMember = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ membershipId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { disableMember: disable } = await import("@/server/modules/admin/team");
    return disable(context.actor, data.membershipId);
  });

export const enableMember = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ membershipId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { enableMember: enable } = await import("@/server/modules/admin/team");
    return enable(context.actor, data.membershipId);
  });

export const revokeMemberSessions = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ membershipId: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { revokeMemberSessions: revoke } = await import("@/server/modules/admin/team");
    return revoke(context.actor, data.membershipId);
  });
