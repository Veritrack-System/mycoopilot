import { useMemo, useState } from "react";

import { EmptyState } from "@/components/admin/kit/states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { flatPermissions, grantKeys, joinLabels, permissionDiff, requiredBy, sameKeys, type PermissionGroup, type PermissionItem } from "./draft";
import { RiskBadge } from "./status";

type Filter = "all" | "enabled" | "disabled" | "high" | "changed";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "enabled", label: "Enabled" },
  { id: "disabled", label: "Disabled" },
  { id: "high", label: "High risk" },
  { id: "changed", label: "Changed" },
];

export function PermissionWorkspace({
  groups,
  saved,
  selected,
  onSelected,
  members,
  readOnly,
  saving,
  nameReady,
  saveState,
  onSave,
  onReset,
}: {
  groups: PermissionGroup[];
  saved: string[];
  selected: string[];
  onSelected: (next: string[]) => void;
  members: { id: string; name: string }[];
  readOnly: boolean;
  saving: boolean;
  nameReady: boolean;
  saveState: { kind: "idle" | "saved" | "error"; message?: string };
  onSave: () => void;
  onReset: () => void;
}) {
  const [moduleId, setModuleId] = useState("all");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const items = useMemo(() => flatPermissions(groups), [groups]);
  const labels = useMemo(() => new Map(items.map((item) => [item.key, item.label])), [items]);
  const dirty = !sameKeys(saved, selected);
  const diff = permissionDiff(saved, selected);
  const savedSet = useMemo(() => new Set(saved), [saved]);

  function apply(next: string[]) {
    setNotice(null);
    onSelected([...new Set(next)]);
  }

  function toggle(item: PermissionItem, checked: boolean) {
    if (readOnly || saving) return;
    if (checked) {
      apply([...selected, ...grantKeys(item.key, items)]);
      return;
    }
    const holders = requiredBy(item.key, selected, items);
    if (holders.length > 0) {
      const names = joinLabels(holders.map((holder) => holder.label));
      setNotice(`${item.label} stays on because ${names} ${holders.length === 1 ? "needs" : "need"} it.`);
      return;
    }
    apply(selected.filter((key) => key !== item.key));
  }

  const needle = query.trim().toLowerCase();
  const moduleGroups = moduleId === "all" ? groups : groups.filter((group) => group.module === moduleId);
  const visibleGroups = moduleGroups
    .map((group) => ({
      ...group,
      permissions: group.permissions.filter((item) => matches(item, needle, filter, selected, savedSet, group.module)),
    }))
    .filter((group) => group.permissions.length > 0);
  const enabledTotal = items.filter((item) => selected.includes(item.key)).length;
  const status = !nameReady && !readOnly ? "Enter a role name before saving." : statusLine({ readOnly, saving, dirty, saveState });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="sticky top-12 z-10 -mx-4 flex min-w-0 flex-col gap-3 border-b bg-background px-4 py-3 md:-mx-6 md:px-6">
        <div className="flex min-w-0 flex-col gap-2 lg:flex-row lg:items-center">
          <Input
            value={query}
            placeholder="Search permissions"
            aria-label="Search permissions"
            className="min-w-0 lg:max-w-xs"
            onChange={(event) => setQuery(event.target.value)}
          />
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={filter}
            onValueChange={(value) => setFilter((value || "all") as Filter)}
            aria-label="Filter permissions"
            className="w-full max-w-full flex-wrap"
          >
            {FILTERS.map((item) => (
              <ToggleGroupItem key={item.id} value={item.id}>
                {item.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-xs text-muted-foreground" role="status">
            {status}
          </p>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" className="xl:hidden" onClick={() => setReviewOpen(true)}>
              Review{diff.added.length + diff.removed.length > 0 ? ` (${diff.added.length + diff.removed.length})` : ""}
            </Button>
            {readOnly ? null : (
              <>
                <Button type="button" variant="ghost" size="sm" disabled={!dirty || saving} onClick={onReset}>
                  Reset
                </Button>
                <Button type="button" size="sm" disabled={!dirty || saving || !nameReady} onClick={onSave}>
                  {saving ? "Saving…" : "Save permissions"}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      {notice ? (
        <p className="text-sm text-muted-foreground" role="status">
          {notice}
        </p>
      ) : null}

      <div className="lg:hidden">
        <Select value={moduleId} onValueChange={setModuleId}>
          <SelectTrigger size="sm" aria-label="Permission modules" className="w-full min-w-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All permissions ({enabledTotal} of {items.length})</SelectItem>
            {groups.map((group) => (
              <SelectItem key={group.module} value={group.module}>
                {group.module} ({countOn(group, selected)} of {group.permissions.length})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[12.5rem_minmax(0,1fr)] xl:grid-cols-[12.5rem_minmax(0,1fr)_18rem]">
        <nav aria-label="Permission modules" className="sticky top-36 hidden min-w-0 flex-col gap-0.5 self-start lg:flex">
          <ModuleButton
            current={moduleId === "all"}
            label="All permissions"
            count={`${enabledTotal}/${items.length}`}
            onClick={() => setModuleId("all")}
          />
          {groups.map((group) => (
            <ModuleButton
              key={group.module}
              current={moduleId === group.module}
              label={group.module}
              count={`${countOn(group, selected)}/${group.permissions.length}`}
              onClick={() => setModuleId(group.module)}
            />
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-6">
          {visibleGroups.length === 0 ? (
            <EmptyState
              title="No permissions match."
              description={moduleId === "all" ? "Try another word, or clear the filter." : "Nothing in this module matches. Search can look through every module."}
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (moduleId !== "all" && needle) {
                      setModuleId("all");
                      return;
                    }
                    setQuery("");
                    setFilter("all");
                    setModuleId("all");
                  }}
                >
                  {moduleId !== "all" && needle ? "Search all modules" : "Clear search"}
                </Button>
              }
            />
          ) : (
            visibleGroups.map((group) => (
              <section key={group.module} className="flex min-w-0 flex-col gap-2">
                <h3 className="text-sm font-medium">{group.module}</h3>
                <ul className="flex min-w-0 flex-col">
                  {group.permissions.map((item) => (
                    <PermissionRow
                      key={item.key}
                      item={item}
                      checked={selected.includes(item.key)}
                      changed={selected.includes(item.key) !== savedSet.has(item.key)}
                      holders={requiredBy(item.key, selected, items)}
                      labels={labels}
                      disabled={readOnly || saving}
                      onToggle={(checked) => toggle(item, checked)}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>

        <aside className="sticky top-36 hidden min-w-0 self-start xl:block">
          <AccessInspector members={members} selected={selected} diff={diff} items={items} labels={labels} dirty={dirty} />
        </aside>
      </div>

      <Sheet open={reviewOpen} onOpenChange={setReviewOpen}>
        <SheetContent side="right" className="w-full min-h-0 overflow-y-auto sm:max-w-sm">
          <SheetHeader>
            <SheetTitle>Access</SheetTitle>
            <SheetDescription>Pending changes for this role.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <AccessInspector members={members} selected={selected} diff={diff} items={items} labels={labels} dirty={dirty} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ModuleButton({
  current,
  label,
  count,
  onClick,
}: {
  current: boolean;
  label: string;
  count: string;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("w-full justify-start", current ? "bg-muted font-medium text-foreground" : "font-normal text-muted-foreground")}
      aria-current={current ? "location" : undefined}
      onClick={onClick}
    >
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
    </Button>
  );
}

function PermissionRow({
  item,
  checked,
  changed,
  holders,
  labels,
  disabled,
  onToggle,
}: {
  item: PermissionItem;
  checked: boolean;
  changed: boolean;
  holders: PermissionItem[];
  labels: Map<string, string>;
  disabled: boolean;
  onToggle: (checked: boolean) => void;
}) {
  const locked = checked && holders.length > 0;
  const also = item.requires.map((key) => labels.get(key) ?? key);
  const holderNames = joinLabels(holders.map((holder) => holder.label));
  return (
    <li className={cn("border-b last:border-b-0", changed && "bg-muted/40")}>
      <label className={cn("flex min-w-0 items-start gap-3 py-3", locked ? "cursor-not-allowed" : "cursor-pointer")}>
        <Checkbox
          className="mt-0.5"
          checked={checked}
          disabled={disabled || locked}
          onCheckedChange={(value) => onToggle(value === true)}
          aria-describedby={locked || (checked && also.length > 0) ? `${item.key}-note` : undefined}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{item.label}</span>
            <RiskBadge risk={item.risk} />
          </span>
          <span className="text-xs text-muted-foreground">{item.description}</span>
          {locked || (checked && also.length > 0) ? (
            <span id={`${item.key}-note`} className="text-xs text-muted-foreground">
              {locked
                ? `${item.label} stays on because ${holderNames} ${holders.length === 1 ? "needs" : "need"} it.`
                : `Also gives ${also.join(", ")}.`}
            </span>
          ) : null}
        </span>
      </label>
    </li>
  );
}

function AccessInspector({
  members,
  selected,
  diff,
  items,
  labels,
  dirty,
}: {
  members: { id: string; name: string }[];
  selected: readonly string[];
  diff: { added: string[]; removed: string[] };
  items: PermissionItem[];
  labels: Map<string, string>;
  dirty: boolean;
}) {
  const byKey = new Map(items.map((item) => [item.key, item]));
  const required = diff.added.filter((key) => requiredBy(key, selected, items).length > 0);
  const granted = diff.added.filter((key) => !required.includes(key));
  const high = diff.added.filter((key) => byKey.get(key)?.risk === "high");
  const memberLine =
    members.length === 0
      ? "Nobody has this role yet."
      : members.length === 1
        ? "1 member has this role. Other roles they hold stay as they are."
        : `${members.length} members have this role. Other roles they hold stay as they are.`;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">Who is affected</h3>
        <p className="text-sm text-muted-foreground">{memberLine}</p>
        {members.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {members.map((member) => (
              <li key={member.id} className="truncate text-sm">
                {member.name}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">Pending changes</h3>
        {!dirty || (diff.added.length === 0 && diff.removed.length === 0) ? (
          <p className="text-sm text-muted-foreground">No permission changes.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {granted.map((key) => (
              <ChangeLine key={`add-${key}`} verb="Grant" label={labels.get(key) ?? key} risk={byKey.get(key)?.risk} />
            ))}
            {required.map((key) => (
              <li key={`req-${key}`} className="flex min-w-0 flex-col gap-0.5">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted-foreground">Also required</span>
                  <span className="min-w-0 font-medium">{labels.get(key) ?? key}</span>
                  {byKey.get(key)?.risk ? <RiskBadge risk={byKey.get(key)!.risk} /> : null}
                </span>
                <span className="text-xs text-muted-foreground">
                  Required by {joinLabels(requiredBy(key, selected, items).map((item) => item.label))}.
                </span>
              </li>
            ))}
            {diff.removed.map((key) => (
              <ChangeLine key={`remove-${key}`} verb="Remove" label={labels.get(key) ?? key} risk={byKey.get(key)?.risk} />
            ))}
          </ul>
        )}
        {high.length > 0 ? (
          <p className="text-xs text-muted-foreground">Saving a high-risk grant asks you to confirm first.</p>
        ) : null}
      </div>
    </div>
  );
}

function ChangeLine({ verb, label, risk }: { verb: string; label: string; risk?: PermissionItem["risk"] | undefined }) {
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{verb}</span>
      <span className="min-w-0 font-medium">{label}</span>
      {risk ? <RiskBadge risk={risk} /> : null}
    </li>
  );
}

function countOn(group: PermissionGroup, selected: readonly string[]) {
  return group.permissions.filter((item) => selected.includes(item.key)).length;
}

function matches(
  item: PermissionItem,
  needle: string,
  filter: Filter,
  selected: readonly string[],
  saved: ReadonlySet<string>,
  moduleName: string,
) {
  const on = selected.includes(item.key);
  if (filter === "enabled" && !on) return false;
  if (filter === "disabled" && on) return false;
  if (filter === "high" && item.risk !== "high") return false;
  if (filter === "changed" && on === saved.has(item.key)) return false;
  if (!needle) return true;
  return (
    item.label.toLowerCase().includes(needle) ||
    item.description.toLowerCase().includes(needle) ||
    moduleName.toLowerCase().includes(needle)
  );
}

function statusLine({
  readOnly,
  saving,
  dirty,
  saveState,
}: {
  readOnly: boolean;
  saving: boolean;
  dirty: boolean;
  saveState: { kind: "idle" | "saved" | "error"; message?: string };
}) {
  if (readOnly) return "You can view this role but not change it.";
  if (saving) return "Saving…";
  if (saveState.kind === "error") return saveState.message ?? "Couldn't save. Try again.";
  if (dirty) return "Unsaved changes.";
  if (saveState.kind === "saved") return "Saved.";
  return "No unsaved changes.";
}
