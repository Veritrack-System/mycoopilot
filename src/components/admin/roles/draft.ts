export type PermissionRisk = "low" | "medium" | "high";

export type PermissionItem = {
  key: string;
  label: string;
  description: string;
  risk: PermissionRisk;
  requires: string[];
};

export type PermissionGroup = {
  module: string;
  permissions: PermissionItem[];
};

export function flatPermissions(groups: readonly PermissionGroup[]): PermissionItem[] {
  return groups.flatMap((group) => group.permissions);
}

export function sameKeys(left: readonly string[], right: readonly string[]): boolean {
  return left.slice().sort().join() === right.slice().sort().join();
}

export function permissionDiff(saved: readonly string[], selected: readonly string[]) {
  const now = new Set(selected);
  const before = new Set(saved);
  return {
    added: selected.filter((key) => !before.has(key)),
    removed: saved.filter((key) => !now.has(key)),
  };
}

/** Other selected permissions that list this key as a dependency. */
export function requiredBy(key: string, selected: readonly string[], items: readonly PermissionItem[]): PermissionItem[] {
  const on = new Set(selected);
  return items.filter((item) => item.key !== key && on.has(item.key) && item.requires.includes(key));
}

export function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}

export function grantKeys(key: string, items: readonly PermissionItem[]): string[] {
  const item = items.find((entry) => entry.key === key);
  return [key, ...(item?.requires ?? [])];
}
