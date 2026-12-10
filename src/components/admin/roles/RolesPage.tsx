import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminTable, type AdminColumn } from "@/components/admin/kit/AdminTable";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { useStep } from "@/components/admin/kit/useStep";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminUser } from "@/functions/admin-context";
import { createRole } from "@/functions/roles";
import { catalogueQuery, rolesListQuery } from "./queries";

type Row = {
  id: string;
  name: string;
  description: string;
  permissionCount: number;
  memberCount: number;
  isTemplate: boolean;
};

export function RolesPage({ admin }: { admin: AdminUser }) {
  const navigate = useNavigate();
  const list = useQuery(rolesListQuery());
  const catalogue = useQuery(catalogueQuery());
  const [open, setOpen] = useState(false);
  const [template, setTemplate] = useState<string[] | null>(null);
  const canManage = admin.permissions.includes("roles.manage");

  const columns = useMemo<AdminColumn<Row>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        size: 280,
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{row.original.name}</span>
            <span className="truncate text-xs text-muted-foreground">{row.original.description}</span>
          </span>
        ),
      },
      {
        id: "permissions",
        header: "Permissions",
        size: 120,
        cell: ({ row }) => <span className="tabular-nums">{row.original.permissionCount}</span>,
      },
      {
        id: "members",
        header: "Members",
        size: 120,
        cell: ({ row }) => <span className="tabular-nums">{row.original.memberCount}</span>,
      },
    ],
    [],
  );

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Roles"
        description="What each role is allowed to do."
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              {(catalogue.data?.templates ?? []).map((item) => (
                <Button
                  key={item.name}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTemplate([...item.permissions]);
                    setOpen(true);
                  }}
                >
                  {item.name}
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setTemplate([]);
                  setOpen(true);
                }}
              >
                New role
              </Button>
            </div>
          ) : null
        }
      />
      {list.isError ? (
        <LoadError title="We couldn't load roles." onRetry={() => void list.refetch()} retrying={list.isRefetching} />
      ) : (
        <AdminTable
          label="Roles"
          noun={{ one: "role", other: "roles" }}
          columns={columns}
          rows={list.data}
          getRowId={(row) => row.id}
          onRowClick={(row) => void navigate({ to: "/admin/roles/$roleId", params: { roleId: row.id } })}
          empty={
            <EmptyState
              title="No roles yet"
              description="Start from a template or create a blank role."
              action={
                canManage ? (
                  <Button type="button" size="sm" onClick={() => { setTemplate([]); setOpen(true); }}>
                    New role
                  </Button>
                ) : undefined
              }
            />
          }
          mobileRow={(row) => (
            <>
              <span className="truncate font-medium">{row.name}</span>
              <span className="text-xs text-muted-foreground">{row.permissionCount} permissions</span>
            </>
          )}
        />
      )}
      <NewRoleDialog
        open={open}
        permissions={template ?? []}
        onOpenChange={setOpen}
        onCreated={(id) => void navigate({ to: "/admin/roles/$roleId", params: { roleId: id } })}
      />
    </div>
  );
}

function NewRoleDialog({
  open,
  permissions,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  permissions: string[];
  onOpenChange: (open: boolean) => void;
  onCreated: (id: string) => void;
}) {
  const { busy, run } = useStep();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{permissions.length > 0 ? "Start from a template" : "New role"}</DialogTitle>
          <DialogDescription>You can change the permissions on the next screen.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const result = await createRole({ data: { name, description, permissions } });
              if (!result.ok) {
                toast.error(result.message);
                return;
              }
              toast.success("Role created");
              await queryClient.invalidateQueries({ queryKey: ["admin", "roles"] });
              onOpenChange(false);
              onCreated(result.id);
            });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="role-name">Name</Label>
            <Input id="role-name" required value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="role-description">Description</Label>
            <Input id="role-description" value={description} onChange={(event) => setDescription(event.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Creating…" : "Create role"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
