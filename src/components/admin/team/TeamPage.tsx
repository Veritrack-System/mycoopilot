import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { MoreHorizontalIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminTable, type AdminColumn } from "@/components/admin/kit/AdminTable";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { useStep } from "@/components/admin/kit/useStep";
import { PageHeader } from "@/components/admin/PageHeader";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AdminUser } from "@/functions/admin-context";
import {
  disableMember,
  enableMember,
  inviteMember,
  resendInvite,
  revokeInvite,
  revokeMemberSessions,
  setMemberRoles,
} from "@/functions/team";
import { formatDateTime } from "@/lib/date-format";
import { invitationsQuery, membersQuery, roleChoicesQuery } from "./queries";
import { inviteStatus, memberStatus, type TeamSearch } from "./search";
import { InviteStatus, MemberStatus } from "./status";

const ZONE = "Europe/London";

type Member = {
  id: string;
  name: string;
  email: string;
  status: "active" | "disabled";
  isOwner: boolean;
  lastActive: string | null;
  roles: { id: string; name: string }[];
  isYou: boolean;
};

type Invitation = {
  id: string;
  email: string;
  status: "pending" | "expired" | "revoked" | "accepted";
  expiresAt: string;
  roles: { id: string; name: string }[];
};

type Choice = { id: string; name: string; description: string; canGrant: boolean; reason: string | null };

function told(result: { ok: true } | { ok: false; message: string }, success: string) {
  if (!result.ok) {
    toast.error(result.message);
    return false;
  }
  toast.success(success);
  return true;
}

export function TeamPage({ search, admin }: { search: TeamSearch; admin: AdminUser }) {
  const navigate = useNavigate({ from: "/admin/team" });
  const queryClient = useQueryClient();
  const members = useQuery(membersQuery(search));
  const invitations = useQuery(invitationsQuery(search));
  const choices = useQuery({ ...roleChoicesQuery(), enabled: admin.permissions.includes("team.invite") || admin.permissions.includes("roles.assign") });
  const [inviteOpen, setInviteOpen] = useState(false);
  const [rolesFor, setRolesFor] = useState<Member | null>(null);
  const [confirm, setConfirm] = useState<
    | { kind: "disable" | "enable" | "sessions"; member: Member }
    | { kind: "revoke"; invitation: Invitation }
    | null
  >(null);
  const canInvite = admin.permissions.includes("team.invite");
  const canAssign = admin.permissions.includes("roles.assign");
  const canManage = admin.permissions.includes("team.manage");

  function update(next: Partial<TeamSearch>) {
    void navigate({
      search: (current) => ({
        tab: next.tab ?? current.tab,
        page: next.page ?? 1,
        ...(next.q !== undefined ? (next.q ? { q: next.q } : {}) : current.q ? { q: current.q } : {}),
        ...(next.status !== undefined ? (next.status ? { status: next.status } : {}) : current.status ? { status: current.status } : {}),
      }),
    });
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["admin", "team"] });
  }

  const memberColumns = useMemo<AdminColumn<Member>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        size: 220,
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">
              {row.original.name}
              {row.original.isYou ? <span className="text-muted-foreground"> (you)</span> : null}
            </span>
            <span className="truncate text-xs text-muted-foreground">{row.original.email}</span>
          </span>
        ),
      },
      {
        id: "roles",
        header: "Roles",
        size: 200,
        cell: ({ row }) => <RolePills roles={row.original.roles} />,
      },
      {
        id: "status",
        header: "Status",
        size: 140,
        cell: ({ row }) => <MemberStatus status={row.original.status} owner={row.original.isOwner} />,
      },
      {
        id: "active",
        header: "Last active",
        size: 160,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.lastActive ? formatDateTime(row.original.lastActive, ZONE) : "No activity yet"}
          </span>
        ),
      },
      {
        id: "menu",
        header: "",
        size: 48,
        cell: ({ row }) =>
          row.original.isYou ? null : (
            <RowMenu
              member={row.original}
              canAssign={canAssign}
              canManage={canManage}
              onRoles={() => setRolesFor(row.original)}
              onConfirm={(kind) => setConfirm({ kind, member: row.original })}
            />
          ),
      },
    ],
    [canAssign, canManage],
  );

  const inviteColumns = useMemo<AdminColumn<Invitation>[]>(
    () => [
      { accessorKey: "email", header: "Email", size: 220 },
      { id: "roles", header: "Roles", size: 200, cell: ({ row }) => <RolePills roles={row.original.roles} /> },
      { id: "status", header: "Status", size: 120, cell: ({ row }) => <InviteStatus status={row.original.status} /> },
      {
        id: "expires",
        header: "Expires",
        size: 160,
        cell: ({ row }) => <span className="text-xs text-muted-foreground">{formatDateTime(row.original.expiresAt, ZONE)}</span>,
      },
      {
        id: "menu",
        header: "",
        size: 48,
        cell: ({ row }) =>
          canInvite && row.original.status === "pending" ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="icon" variant="ghost" aria-label={`Actions for ${row.original.email}`}>
                  <MoreHorizontalIcon aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() =>
                    void resendInvite({ data: { id: row.original.id } }).then(async (result) => {
                      if (told(result, "Invitation resent")) await refresh();
                    })
                  }
                >
                  Resend
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setConfirm({ kind: "revoke", invitation: row.original })}>
                  Revoke
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null,
      },
    ],
    [canInvite, refresh],
  );

  const memberRows = members.data?.rows;
  const inviteRows = invitations.data?.rows;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Team"
        description="Members of this workspace, and people you've invited."
        actions={
          canInvite ? (
            <Button type="button" size="sm" onClick={() => setInviteOpen(true)}>
              Invite member
            </Button>
          ) : null
        }
      />
      <Tabs value={search.tab} onValueChange={(tab) => update({ tab: tab as TeamSearch["tab"], status: undefined, page: 1 })}>
        <TabsList>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
        </TabsList>
        <TabsContent value="members" className="flex flex-col gap-3">
          <Toolbar
            q={search.q ?? ""}
            status={memberStatus(search)}
            options={["active", "disabled"]}
            onSearch={(q) => update({ q, page: 1 })}
            onStatus={(status) => update({ status, page: 1 })}
          />
          {members.isError ? (
            <LoadError title="We couldn't load members." onRetry={() => void members.refetch()} retrying={members.isRefetching} />
          ) : (
            <AdminTable
              label="Members"
              noun={{ one: "member", other: "members" }}
              columns={memberColumns}
              rows={memberRows}
              getRowId={(row) => row.id}
              refreshing={members.isPlaceholderData}
              pagination={
                members.data
                  ? { page: search.page, pageSize: members.data.pageSize, total: members.data.total, onPage: (page) => update({ page }) }
                  : undefined
              }
              empty={
                <EmptyState
                  title="No members match"
                  description="Try a different name or clear the filter."
                  action={
                    <Button type="button" size="sm" variant="outline" onClick={() => update({ q: "", status: undefined })}>
                      Clear filters
                    </Button>
                  }
                />
              }
              mobileRow={(row) => (
                <>
                  <span className="truncate font-medium">
                    {row.name}
                    {row.isYou ? " (you)" : ""}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{row.email}</span>
                </>
              )}
            />
          )}
        </TabsContent>
        <TabsContent value="invitations" className="flex flex-col gap-3">
          <Toolbar
            q=""
            hideSearch
            status={inviteStatus(search)}
            options={["pending", "expired", "revoked", "accepted"]}
            onSearch={() => undefined}
            onStatus={(status) => update({ status, page: 1 })}
          />
          {invitations.isError ? (
            <LoadError title="We couldn't load invitations." onRetry={() => void invitations.refetch()} retrying={invitations.isRefetching} />
          ) : (
            <AdminTable
              label="Invitations"
              noun={{ one: "invitation", other: "invitations" }}
              columns={inviteColumns}
              rows={inviteRows}
              getRowId={(row) => row.id}
              refreshing={invitations.isPlaceholderData}
              pagination={
                invitations.data
                  ? { page: search.page, pageSize: invitations.data.pageSize, total: invitations.data.total, onPage: (page) => update({ page }) }
                  : undefined
              }
              empty={
                <EmptyState
                  title="No pending invitations"
                  description="Invite someone and they'll get an email with a sign-in link."
                  action={
                    canInvite ? (
                      <Button type="button" size="sm" onClick={() => setInviteOpen(true)}>
                        Invite member
                      </Button>
                    ) : undefined
                  }
                />
              }
              mobileRow={(row) => (
                <>
                  <span className="truncate font-medium">{row.email}</span>
                  <InviteStatus status={row.status} />
                </>
              )}
            />
          )}
        </TabsContent>
      </Tabs>
      <InviteDialog
        open={inviteOpen}
        roles={choices.data ?? []}
        onOpenChange={setInviteOpen}
        onDone={refresh}
      />
      <RolesDialog
        key={rolesFor?.id ?? "closed"}
        member={rolesFor}
        roles={choices.data ?? []}
        onOpenChange={() => setRolesFor(null)}
        onDone={refresh}
      />
      <ConfirmAction
        open={confirm?.kind === "disable" || confirm?.kind === "enable"}
        onOpenChange={(open) => { if (!open) setConfirm(null); }}
        title={confirm?.kind === "enable" ? "Enable this member?" : "Disable this member?"}
        description={
          confirm?.kind === "enable"
            ? "They can sign in again with their current roles."
            : "They are signed out at once and can't open the admin until you enable them."
        }
        confirmLabel={confirm?.kind === "enable" ? "Enable" : "Disable"}
        destructive={confirm?.kind === "disable"}
        onConfirm={async () => {
          if (!confirm || (confirm.kind !== "disable" && confirm.kind !== "enable")) return false;
          const call = confirm.kind === "disable" ? disableMember : enableMember;
          const result = await call({ data: { membershipId: confirm.member.id } });
          const ok = told(result, confirm.kind === "disable" ? "Member disabled" : "Member enabled");
          if (ok) await refresh();
          return ok;
        }}
      />
      <ConfirmAction
        open={confirm?.kind === "sessions"}
        onOpenChange={(open) => { if (!open) setConfirm(null); }}
        title="Sign this member out everywhere?"
        description="Their current sessions stop working. They can sign in again."
        confirmLabel="Sign out"
        onConfirm={async () => {
          if (confirm?.kind !== "sessions") return false;
          const result = await revokeMemberSessions({ data: { membershipId: confirm.member.id } });
          const ok = told(result, "Signed out");
          if (ok) await refresh();
          return ok;
        }}
      />
      <ConfirmAction
        open={confirm?.kind === "revoke"}
        onOpenChange={(open) => { if (!open) setConfirm(null); }}
        title="Revoke this invitation?"
        description="The link stops working at once."
        confirmLabel="Revoke"
        destructive
        onConfirm={async () => {
          if (confirm?.kind !== "revoke") return false;
          const result = await revokeInvite({ data: { id: confirm.invitation.id } });
          const ok = told(result, "Invitation revoked");
          if (ok) await refresh();
          return ok;
        }}
      />
    </div>
  );
}

function RolePills({ roles }: { roles: { id: string; name: string }[] }) {
  const shown = roles.slice(0, 2);
  const extra = roles.length - shown.length;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {shown.map((role) => (
        <Badge key={role.id} variant="outline">{role.name}</Badge>
      ))}
      {extra > 0 ? <span className="text-xs text-muted-foreground">+{extra}</span> : null}
    </span>
  );
}

function RowMenu({
  member,
  canAssign,
  canManage,
  onRoles,
  onConfirm,
}: {
  member: Member;
  canAssign: boolean;
  canManage: boolean;
  onRoles: () => void;
  onConfirm: (kind: "disable" | "enable" | "sessions") => void;
}) {
  if (member.isOwner && !canManage) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={`Actions for ${member.name}`}>
          <MoreHorizontalIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canAssign && !member.isOwner ? <DropdownMenuItem onSelect={onRoles}>Change roles</DropdownMenuItem> : null}
        {canManage && !member.isOwner ? (
          <DropdownMenuItem onSelect={() => onConfirm(member.status === "disabled" ? "enable" : "disable")}>
            {member.status === "disabled" ? "Enable" : "Disable"}
          </DropdownMenuItem>
        ) : null}
        {canManage ? <DropdownMenuItem onSelect={() => onConfirm("sessions")}>Sign out everywhere</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Toolbar({
  q,
  hideSearch,
  status,
  options,
  onSearch,
  onStatus,
}: {
  q: string;
  hideSearch?: boolean;
  status: string | undefined;
  options: string[];
  onSearch: (q: string) => void;
  onStatus: (status: TeamSearch["status"]) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
      {hideSearch ? null : (
        <Input
          value={q}
          placeholder="Search name or email"
          aria-label="Search members"
          className="sm:max-w-sm"
          onChange={(event) => onSearch(event.target.value)}
        />
      )}
      <div className="flex flex-wrap gap-1">
        <Button type="button" size="sm" variant={status ? "outline" : "secondary"} onClick={() => onStatus(undefined)}>
          All
        </Button>
        {options.map((option) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={status === option ? "secondary" : "outline"}
            onClick={() => onStatus(option as TeamSearch["status"])}
          >
            {option[0]?.toUpperCase()}
            {option.slice(1)}
          </Button>
        ))}
      </div>
    </div>
  );
}

function RoleChecklist({
  roles,
  selected,
  onChange,
}: {
  roles: Choice[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <div className="flex max-h-64 flex-col gap-3 overflow-y-auto">
      {roles.map((role) => {
        const box = (
          <label key={role.id} className="flex items-start gap-2">
            <Checkbox
              checked={selected.includes(role.id)}
              disabled={!role.canGrant}
              onCheckedChange={(checked) =>
                onChange(checked ? [...selected, role.id] : selected.filter((id) => id !== role.id))
              }
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-medium">{role.name}</span>
              <span className="text-xs text-muted-foreground">{role.description}</span>
            </span>
          </label>
        );
        if (role.canGrant || !role.reason) return box;
        return (
          <Tooltip key={role.id}>
            <TooltipTrigger asChild>{box}</TooltipTrigger>
            <TooltipContent>{role.reason}</TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

function InviteDialog({
  open,
  roles,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  roles: Choice[];
  onOpenChange: (open: boolean) => void;
  onDone: () => Promise<void>;
}) {
  const { busy, run } = useStep();
  const [email, setEmail] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite member</DialogTitle>
          <DialogDescription>They'll get an email and can join with a sign-in code.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const result = await inviteMember({ data: { email, roleIds: selected } });
              if (!told(result, "Invitation sent")) return;
              setEmail("");
              setSelected([]);
              onOpenChange(false);
              await onDone();
            });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="invite-email">Email</Label>
            <Input id="invite-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <RoleChecklist roles={roles} selected={selected} onChange={setSelected} />
          <DialogFooter>
            <Button type="submit" size="sm" disabled={busy || selected.length === 0}>
              {busy ? "Sending…" : "Send invite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RolesDialog({
  member,
  roles,
  onOpenChange,
  onDone,
}: {
  member: Member | null;
  roles: Choice[];
  onOpenChange: () => void;
  onDone: () => Promise<void>;
}) {
  const { busy, run } = useStep();
  const [selected, setSelected] = useState<string[]>(() => member?.roles.map((role) => role.id) ?? []);
  return (
    <Dialog open={member !== null} onOpenChange={(open) => { if (!open) onOpenChange(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change roles</DialogTitle>
          <DialogDescription>{member ? `Choose roles for ${member.name}.` : ""}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!member) return;
            void run(async () => {
              const result = await setMemberRoles({ data: { membershipId: member.id, roleIds: selected } });
              if (!told(result, "Roles updated")) return;
              onOpenChange();
              await onDone();
            });
          }}
        >
          <RoleChecklist roles={roles} selected={selected} onChange={setSelected} />
          <DialogFooter>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Saving…" : "Save roles"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
