import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { BackLink } from "@/components/admin/BackLink";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { deleteRole, updateRole } from "@/functions/roles";
import { catalogueQuery, previewQuery, roleQuery } from "./queries";
import { RiskBadge } from "./status";

export function RoleEditor({ roleId }: { roleId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const role = useQuery(roleQuery(roleId));
  const catalogue = useQuery(catalogueQuery());
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const loaded = role.data;

  useEffect(() => {
    if (!loaded) return;
    setName(loaded.name);
    setDescription(loaded.description);
    setSelected(loaded.permissions);
  }, [loaded]);

  const dirty =
    Boolean(loaded) &&
    (name !== loaded?.name ||
      description !== loaded?.description ||
      selected.slice().sort().join() !== loaded?.permissions.slice().sort().join());
  const preview = useQuery({ ...previewQuery(roleId, selected), enabled: dirty });
  const readOnly = loaded ? !loaded.canManage : false;
  const labels = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of catalogue.data?.groups ?? []) {
      for (const item of group.permissions) map.set(item.key, item.label);
    }
    return map;
  }, [catalogue.data]);

  async function save() {
    setSaving(true);
    const result = await updateRole({ data: { id: roleId, name, description, permissions: selected } });
    setSaving(false);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    toast.success(
      result.membersAffected > 0
        ? `Saved. ${result.membersAffected} ${result.membersAffected === 1 ? "member" : "members"} use this role.`
        : "Role saved",
    );
    await queryClient.invalidateQueries({ queryKey: ["admin", "roles"] });
  }

  if (role.isError) {
    return <LoadError title="We couldn't load this role." onRetry={() => void role.refetch()} retrying={role.isRefetching} />;
  }
  if (role.data === null) {
    return (
      <EmptyState
        title="Role not found"
        description="It may have been deleted."
        action={<BackLink to="/admin/roles" />}
      />
    );
  }
  if (!loaded || !catalogue.data) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const needle = query.trim().toLowerCase();

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <SettingsSection
          title="Details"
          description="The name members see when you assign this role."
          dirty={dirty}
          saving={saving}
          readOnly={readOnly}
          readOnlyReason="You can view this role but not change it."
          onSave={() => void save()}
          onReset={() => {
            setName(loaded.name);
            setDescription(loaded.description);
            setSelected(loaded.permissions);
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="role-name">Name</Label>
            <Input id="role-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="role-description">Description</Label>
            <Input id="role-description" value={description} onChange={(event) => setDescription(event.target.value)} />
          </div>
        </SettingsSection>
        <SettingsSection
          title="Permissions"
          description="Ticking a permission also turns on the ones it needs."
          dirty={dirty}
          saving={saving}
          readOnly={readOnly}
          onSave={() => void save()}
          onReset={() => setSelected(loaded.permissions)}
        >
          <Input
            value={query}
            placeholder="Search permissions"
            aria-label="Search permissions"
            onChange={(event) => setQuery(event.target.value)}
          />
          {catalogue.data.groups.map((group) => {
            const items = group.permissions.filter(
              (item) =>
                !needle ||
                item.label.toLowerCase().includes(needle) ||
                item.description.toLowerCase().includes(needle),
            );
            if (items.length === 0) return null;
            return (
              <div key={group.module} className="flex flex-col gap-3">
                <h3 className="text-sm font-medium">{group.module}</h3>
                {items.map((item) => (
                  <label key={item.key} className="flex items-start gap-2">
                    <Checkbox
                      checked={selected.includes(item.key)}
                      onCheckedChange={(checked) => {
                        setSelected((current) => {
                          if (!checked) return current.filter((key) => key !== item.key);
                          return [...new Set([...current, item.key, ...item.requires])];
                        });
                      }}
                    />
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {item.label}
                        <RiskBadge risk={item.risk} />
                      </span>
                      <span className="text-xs text-muted-foreground">{item.description}</span>
                      {item.requires.length > 0 && selected.includes(item.key) ? (
                        <span className="text-xs text-muted-foreground">
                          Also gives: {item.requires.map((key) => labels.get(key) ?? key).join(", ")}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))}
              </div>
            );
          })}
        </SettingsSection>
        {readOnly ? null : (
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirm(true)}>
              Delete role
            </Button>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <Frame spacing="sm">
          <FrameHeader>
            <FrameTitle>Who has this role</FrameTitle>
            <FrameDescription>Members assigned to it now.</FrameDescription>
          </FrameHeader>
          <FramePanel>
            {loaded.members.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody has this role yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {loaded.members.map((member) => (
                  <li key={member.id} className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{member.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{member.email}</span>
                  </li>
                ))}
              </ul>
            )}
          </FramePanel>
        </Frame>
        <Frame spacing="sm">
          <FrameHeader>
            <FrameTitle>What changes</FrameTitle>
            <FrameDescription>
              {preview.data
                ? `${preview.data.membersAffected} ${preview.data.membersAffected === 1 ? "member" : "members"} would be affected.`
                : "Shown when you change permissions."}
            </FrameDescription>
          </FrameHeader>
          <FramePanel>
            {preview.data && (preview.data.added.length > 0 || preview.data.removed.length > 0) ? (
              <ul className="flex flex-col gap-1 text-sm">
                {preview.data.added.map((key) => (
                  <li key={`add-${key}`}>Add {labels.get(key) ?? key}</li>
                ))}
                {preview.data.removed.map((key) => (
                  <li key={`remove-${key}`}>Remove {labels.get(key) ?? key}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No permission changes yet.</p>
            )}
          </FramePanel>
        </Frame>
      </div>
      <ConfirmAction
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this role?"
        description="This only works when no member or pending invitation still has it."
        confirmLabel="Delete role"
        destructive
        onConfirm={async () => {
          const result = await deleteRole({ data: { id: roleId } });
          if (!result.ok) {
            toast.error(result.message);
            return false;
          }
          toast.success("Role deleted");
          await queryClient.invalidateQueries({ queryKey: ["admin", "roles"] });
          await navigate({ to: "/admin/roles" });
          return true;
        }}
      />
    </div>
  );
}
