import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { BackLink } from "@/components/admin/BackLink";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { PageColumn } from "@/components/admin/kit/PageColumn";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { deleteRole, updateRole } from "@/functions/roles";
import { flatPermissions, joinLabels, permissionDiff, requiredBy, sameKeys } from "./draft";
import { PermissionWorkspace } from "./PermissionWorkspace";
import { catalogueQuery, roleQuery } from "./queries";
import { RoleMembers } from "./RoleMembers";
import { RiskBadge } from "./status";

type TabId = "general" | "permissions" | "members";
type SaveState = { kind: "idle" | "saved" | "error"; message?: string };

export function RoleEditor({ roleId }: { roleId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const role = useQuery(roleQuery(roleId));
  const catalogue = useQuery(catalogueQuery());
  const [tab, setTab] = useState<TabId>("general");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const loaded = role.data;
  const serverKey = loaded
    ? `${loaded.id}\0${loaded.name}\0${loaded.description}\0${loaded.permissions.join("\0")}`
    : "";
  const [seed, setSeed] = useState("");
  if (loaded && seed !== serverKey) {
    setSeed(serverKey);
    setName(loaded.name);
    setDescription(loaded.description);
    setSelected(loaded.permissions);
    setSaveState({ kind: "idle" });
  }

  const items = useMemo(() => flatPermissions(catalogue.data?.groups ?? []), [catalogue.data]);
  const labels = useMemo(() => new Map(items.map((item) => [item.key, item])), [items]);
  const detailsDirty = Boolean(loaded) && (name !== loaded?.name || description !== loaded?.description);
  const permissionsDirty = Boolean(loaded) && !sameKeys(selected, loaded?.permissions ?? []);
  const diff = permissionDiff(loaded?.permissions ?? [], selected);
  const highGrants = diff.added.filter((key) => labels.get(key)?.risk === "high");

  async function persist() {
    if (saving) return false;
    const trimmed = name.trim();
    if (trimmed.length < 1) {
      toast.error("Enter a role name.");
      return false;
    }
    setSaving(true);
    const result = await updateRole({ data: { id: roleId, name: trimmed, description, permissions: selected } });
    setSaving(false);
    if (!result.ok) {
      setSaveState({ kind: "error", message: result.message });
      toast.error(result.message);
      return false;
    }
    setSaveState({ kind: "saved" });
    toast.success(
      result.membersAffected > 0
        ? `Saved. ${result.membersAffected} ${result.membersAffected === 1 ? "member has" : "members have"} this role.`
        : "Role saved",
    );
    await queryClient.invalidateQueries({ queryKey: ["admin", "roles"] });
    return true;
  }

  function requestSave() {
    if (saving || !loaded?.canManage) return;
    if (name.trim().length < 1) {
      toast.error("Enter a role name.");
      return;
    }
    if (highGrants.length > 0) {
      setReviewOpen(true);
      return;
    }
    void persist();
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
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-16" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  const memberCount = loaded.members.length;
  const memberLabel = memberCount === 1 ? "1 member" : `${memberCount} members`;
  const readOnly = !loaded.canManage;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/admin/roles">Roles</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{loaded.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <PageHeader
        title={name.trim() || loaded.name}
        description={description.trim() || "No description yet."}
        actions={<p className="text-sm text-muted-foreground tabular-nums">{memberLabel}</p>}
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabId)} className="w-full flex-col gap-4">
        <div className="min-w-0 overflow-x-auto">
          <TabsList>
            <TabsTrigger value="general">
              General
              {detailsDirty ? <span className="text-xs font-normal text-muted-foreground">Unsaved</span> : null}
            </TabsTrigger>
            <TabsTrigger value="permissions">
              Permissions
              {permissionsDirty ? <span className="text-xs font-normal text-muted-foreground">Unsaved</span> : null}
            </TabsTrigger>
            <TabsTrigger value="members">Assigned members</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="general" className="min-w-0">
          <PageColumn>
            <SettingsSection
              title="Details"
              description="The name members see when you assign this role."
              dirty={detailsDirty}
              saving={saving}
              readOnly={readOnly}
              readOnlyReason="You can view this role but not change it."
              saveLabel="Save changes"
              note={detailsDirty ? "Unsaved changes stay on this role until you save." : "Saved with the permissions on this role."}
              onSave={requestSave}
              onReset={() => {
                setName(loaded.name);
                setDescription(loaded.description);
              }}
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="role-name">Name</Label>
                <Input
                  id="role-name"
                  value={name}
                  maxLength={60}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSaveState({ kind: "idle" });
                  }}
                />
                {name.trim().length < 1 ? <p className="text-xs text-muted-foreground">Enter a role name.</p> : null}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="role-description">Description</Label>
                <Input
                  id="role-description"
                  value={description}
                  maxLength={300}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    setSaveState({ kind: "idle" });
                  }}
                />
              </div>
            </SettingsSection>
            {readOnly ? null : (
              <>
                <Separator />
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex flex-col gap-0.5">
                    <h2 className="text-sm font-medium">Delete role</h2>
                    <p className="text-sm text-muted-foreground">
                      This only works when no member or pending invitation still has it.
                    </p>
                  </div>
                  <div>
                    <Button type="button" variant="outline" size="sm" onClick={() => setDeleteOpen(true)}>
                      Delete role
                    </Button>
                  </div>
                </div>
              </>
            )}
          </PageColumn>
        </TabsContent>

        <TabsContent value="permissions" className="min-w-0">
          <PermissionWorkspace
            groups={catalogue.data.groups}
            saved={loaded.permissions}
            selected={selected}
            onSelected={(next) => {
              setSelected(next);
              setSaveState({ kind: "idle" });
            }}
            members={loaded.members}
            readOnly={readOnly}
            saving={saving}
            nameReady={name.trim().length > 0}
            saveState={saveState}
            onSave={requestSave}
            onReset={() => {
              setSelected(loaded.permissions);
              setSaveState({ kind: "idle" });
            }}
          />
        </TabsContent>

        <TabsContent value="members" className="min-w-0">
          <RoleMembers members={loaded.members} />
        </TabsContent>
      </Tabs>

      <ConfirmAction
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        title="Save these permissions?"
        description={
          memberCount === 0
            ? "Nobody has this role yet. Other roles are unchanged."
            : `${memberLabel} ${memberCount === 1 ? "has" : "have"} this role. Other roles they hold stay as they are.`
        }
        confirmLabel="Save changes"
        onConfirm={persist}
      >
        <ul className="flex flex-col gap-2 text-sm">
          {diff.added
            .filter((key) => requiredBy(key, selected, items).length === 0)
            .map((key) => (
              <li key={`grant-${key}`} className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">Grant</span>
                <span className="font-medium">{labels.get(key)?.label ?? key}</span>
                {labels.get(key) ? <RiskBadge risk={labels.get(key)!.risk} /> : null}
              </li>
            ))}
          {diff.added
            .filter((key) => requiredBy(key, selected, items).length > 0)
            .map((key) => (
              <li key={`need-${key}`} className="flex flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground">Also required</span>
                  <span className="font-medium">{labels.get(key)?.label ?? key}</span>
                  {labels.get(key) ? <RiskBadge risk={labels.get(key)!.risk} /> : null}
                </span>
                <span className="text-xs text-muted-foreground">
                  Required by {joinLabels(requiredBy(key, selected, items).map((item) => item.label))}.
                </span>
              </li>
            ))}
          {diff.removed.map((key) => (
            <li key={`remove-${key}`} className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">Remove</span>
              <span className="font-medium">{labels.get(key)?.label ?? key}</span>
            </li>
          ))}
        </ul>
      </ConfirmAction>

      <ConfirmAction
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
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
