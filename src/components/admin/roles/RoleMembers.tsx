import { Link } from "@tanstack/react-router";

import { EmptyState } from "@/components/admin/kit/states";
import { MemberStatus } from "@/components/admin/team/status";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

export type RoleMember = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  status: string;
  isOwner: boolean;
};

function initials(name: string, email: string) {
  return (name || email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function RoleMembers({ members }: { members: RoleMember[] }) {
  if (members.length === 0) {
    return (
      <EmptyState
        title="Nobody has this role."
        description="Assign it from Team. A member can hold more than one role."
        action={
          <Button type="button" variant="outline" size="sm" asChild>
            <Link to="/admin/team" search={{ tab: "members", page: 1 }}>Open Team</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {members.length === 1 ? "1 member has this role." : `${members.length} members have this role.`} Other roles they hold stay as they are.
        </p>
        <Button type="button" variant="outline" size="sm" asChild>
          <Link to="/admin/team" search={{ tab: "members", page: 1 }}>Open Team</Link>
        </Button>
      </div>
      <ul className="flex min-w-0 flex-col">
        {members.map((member) => (
          <li key={member.id} className="flex min-w-0 flex-wrap items-center gap-3 border-b py-3 last:border-b-0">
            <Avatar size="sm">
              {member.image ? <AvatarImage src={member.image} alt="" /> : null}
              <AvatarFallback>{initials(member.name, member.email)}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{member.name}</span>
              <span className="truncate text-xs text-muted-foreground">{member.email}</span>
            </div>
            {member.status === "active" || member.status === "disabled" ? (
              <MemberStatus status={member.status} owner={member.isOwner} />
            ) : (
              <span className="text-xs text-muted-foreground">{member.status}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
