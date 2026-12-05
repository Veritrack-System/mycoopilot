import { z } from "zod";

export const teamSearchSchema = z.object({
  tab: z.enum(["members", "invitations"]).catch("members"),
  q: z.string().optional().catch(undefined),
  status: z
    .enum(["active", "disabled", "pending", "expired", "revoked", "accepted"])
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).catch(1),
});

export type TeamSearch = z.infer<typeof teamSearchSchema>;

export function memberStatus(search: TeamSearch): "active" | "disabled" | undefined {
  return search.status === "active" || search.status === "disabled" ? search.status : undefined;
}

export function inviteStatus(
  search: TeamSearch,
): "pending" | "expired" | "revoked" | "accepted" | undefined {
  return search.status === "pending" ||
    search.status === "expired" ||
    search.status === "revoked" ||
    search.status === "accepted"
    ? search.status
    : undefined;
}
