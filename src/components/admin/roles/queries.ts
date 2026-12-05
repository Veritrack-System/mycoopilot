import { queryOptions } from "@tanstack/react-query";

import { getRole, listRoles, permissionCatalogue, previewRoleChange } from "@/functions/roles";

export function rolesListQuery() {
  return queryOptions({
    queryKey: ["admin", "roles"],
    queryFn: () => listRoles(),
  });
}

export function roleQuery(id: string) {
  return queryOptions({
    queryKey: ["admin", "roles", id],
    queryFn: () => getRole({ data: { id } }),
  });
}

export function catalogueQuery() {
  return queryOptions({
    queryKey: ["admin", "roles", "catalogue"],
    queryFn: () => permissionCatalogue(),
  });
}

export function previewQuery(id: string, permissions: string[]) {
  return queryOptions({
    queryKey: ["admin", "roles", id, "preview", permissions],
    queryFn: () => previewRoleChange({ data: { id, permissions } }),
  });
}
