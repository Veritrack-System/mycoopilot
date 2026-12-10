import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { BookingRange } from "@/components/admin/bookings/BookingRange";
import { AdminTable, type AdminColumn } from "@/components/admin/kit/AdminTable";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatDateTime } from "@/lib/date-format";
import { auditEntryQuery, auditQuery } from "./queries";
import type { AuditSearch } from "./search";

type Row = {
  id: string;
  action: string;
  area: string;
  summary: string;
  createdAt: string;
  who: { name: string; email: string | null };
};

export function AuditPage({ search }: { search: AuditSearch }) {
  const navigate = useNavigate({ from: "/admin/audit" });
  const list = useQuery(auditQuery(search));
  const [openId, setOpenId] = useState<string | null>(null);
  const zone = list.data?.hostTimezone ?? "Europe/London";

  function update(next: Partial<AuditSearch>) {
    void navigate({
      search: (current) => {
        const merged = { ...current, page: 1, ...next };
        return {
          page: merged.page ?? 1,
          ...(merged.q ? { q: merged.q } : {}),
          ...(merged.area ? { area: merged.area } : {}),
          ...(merged.actorId ? { actorId: merged.actorId } : {}),
          ...(merged.from ? { from: merged.from } : {}),
          ...(merged.to ? { to: merged.to } : {}),
        };
      },
    });
  }

  const columns = useMemo<AdminColumn<Row>[]>(
    () => [
      {
        id: "when",
        header: "When",
        size: 160,
        cell: ({ row }) => <span className="text-xs text-muted-foreground">{formatDateTime(row.original.createdAt, zone)}</span>,
      },
      {
        id: "who",
        header: "Who",
        size: 180,
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{row.original.who.name}</span>
            {row.original.who.email ? <span className="truncate text-xs text-muted-foreground">{row.original.who.email}</span> : null}
          </span>
        ),
      },
      { accessorKey: "summary", header: "What", size: 320 },
      { id: "area", header: "Area", size: 100, cell: ({ row }) => <Badge variant="outline">{row.original.area}</Badge> },
    ],
    [zone],
  );

  const filtered = Boolean(search.q || search.area || search.actorId || search.from || search.to);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title="Audit log" description="Who changed what, and when." />
      <div className="flex min-w-0 flex-col gap-2">
        <Input
          value={search.q ?? ""}
          placeholder="Search what changed"
          aria-label="Search the audit log"
          className="sm:max-w-sm"
          onChange={(event) => update({ q: event.target.value })}
        />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Select value={search.area ?? "all"} onValueChange={(value) => update({ area: value === "all" ? undefined : value })}>
            <SelectTrigger size="sm" aria-label="Area">
              <SelectValue placeholder="All areas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All areas</SelectItem>
              {(list.data?.areas ?? []).map((area) => (
                <SelectItem key={area} value={area}>{area}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={search.actorId ?? "all"} onValueChange={(value) => update({ actorId: value === "all" ? undefined : value })}>
            <SelectTrigger size="sm" aria-label="Member">
              <SelectValue placeholder="All members" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All members</SelectItem>
              {(list.data?.members ?? []).map((member) => (
                <SelectItem key={member.id} value={member.id}>{member.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <BookingRange from={search.from} to={search.to} onRange={(range) => update(range)} />
        </div>
      </div>
      {list.isError && !list.data ? (
        <LoadError title="We couldn't load the audit log." onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : (
        <AdminTable
          label="Audit log"
          noun={{ one: "entry", other: "entries" }}
          columns={columns}
          rows={list.data?.rows}
          getRowId={(row) => row.id}
          refreshing={list.isPlaceholderData}
          onRowClick={(row) => setOpenId(row.id)}
          pagination={
            list.data
              ? { page: search.page, pageSize: list.data.pageSize, total: list.data.total, onPage: (page) => update({ page }) }
              : undefined
          }
          empty={
            <EmptyState
              title={filtered ? "Nothing matches" : "No audit entries yet"}
              description={filtered ? "Try clearing a filter." : "Changes members make will show up here."}
              action={
                filtered ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => void navigate({ search: { page: 1 } })}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          }
          mobileRow={(row) => (
            <>
              <span className="truncate font-medium">{row.summary}</span>
              <span className="truncate text-xs text-muted-foreground">
                {row.who.name} · {formatDateTime(row.createdAt, zone)}
              </span>
            </>
          )}
        />
      )}
      <AuditSheet id={openId} zone={zone} onOpenChange={(open) => { if (!open) setOpenId(null); }} />
    </div>
  );
}

function AuditSheet({ id, zone, onOpenChange }: { id: string | null; zone: string; onOpenChange: (open: boolean) => void }) {
  const entry = useQuery({ ...auditEntryQuery(id ?? ""), enabled: Boolean(id) });
  const diff = entry.data?.diff;
  const lines = diffLines(diff);
  return (
    <Sheet open={Boolean(id)} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{entry.data?.summary ?? "Audit entry"}</SheetTitle>
          <SheetDescription>
            {entry.data ? `${entry.data.who.name} · ${formatDateTime(entry.data.createdAt, zone)}` : "Loading…"}
          </SheetDescription>
        </SheetHeader>
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">No field changes were recorded.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {lines.map((line) => (
              <li key={line.field}>
                <span className="font-medium">{line.field}</span>
                <span className="text-muted-foreground"> {line.before} → {line.after}</span>
              </li>
            ))}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}

function diffLines(diff: string | null | undefined) {
  if (!diff) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(diff);
  } catch {
    return [];
  }
  if (!isRecord(parsed)) return [];
  const before = isRecord(parsed["before"]) ? parsed["before"] : {};
  const after = isRecord(parsed["after"]) ? parsed["after"] : {};
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return fields.map((field) => ({
    field,
    before: show(before[field]),
    after: show(after[field]),
  }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function show(value: unknown) {
  if (value === undefined || value === null || value === "") return "empty";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}
