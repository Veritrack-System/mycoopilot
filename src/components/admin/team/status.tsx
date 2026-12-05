import { Badge } from "@/components/reui/badge";

export function MemberStatus({ status, owner }: { status: "active" | "disabled"; owner: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {status === "active" ? (
        <Badge variant="success-light">Active</Badge>
      ) : (
        <Badge variant="secondary">Disabled</Badge>
      )}
      {owner ? <Badge variant="info-light">Owner</Badge> : null}
    </span>
  );
}

const INVITE = {
  pending: ["warning-light", "Pending"],
  expired: ["secondary", "Expired"],
  revoked: ["secondary", "Revoked"],
  accepted: ["success-light", "Joined"],
} as const;

export function InviteStatus({ status }: { status: keyof typeof INVITE }) {
  const [variant, label] = INVITE[status];
  return <Badge variant={variant}>{label}</Badge>;
}
