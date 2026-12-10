import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { toast } from "sonner";

import { AdminTable, type AdminColumn } from "@/components/admin/kit/AdminTable";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/lib/date-format";
import { contactsQuery } from "./queries";
import type { ContactsSearch } from "./search";

const ZONE = "Europe/London";

type Row = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  bookings: number;
  lastBookingAt: string | null;
};

export function ContactsPage({ search }: { search: ContactsSearch }) {
  const navigate = useNavigate({ from: "/admin/contacts/" });
  const list = useQuery(contactsQuery(search));
  function update(next: Partial<ContactsSearch>) {
    void navigate({
      search: (current) => ({
        page: next.page ?? 1,
        ...((next.q !== undefined ? next.q : current.q) ? { q: next.q !== undefined ? next.q : current.q } : {}),
      }),
    });
  }
  const columns = useMemo<AdminColumn<Row>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        size: 220,
        cell: ({ row }) => (
          <Link
            to="/admin/contacts/$contactId"
            params={{ contactId: row.original.id }}
            className="flex min-w-0 flex-col"
          >
            <span className="truncate font-medium">{row.original.name}</span>
            <span className="truncate text-xs text-muted-foreground">{row.original.company || "No company"}</span>
          </Link>
        ),
      },
      { accessorKey: "email", header: "Email", size: 220 },
      {
        id: "bookings",
        header: "Bookings",
        size: 100,
        cell: ({ row }) => <span className="tabular-nums">{row.original.bookings}</span>,
      },
      {
        id: "last",
        header: "Last booking",
        size: 140,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.lastBookingAt ? formatDay(row.original.lastBookingAt, ZONE, { year: true }) : "None yet"}
          </span>
        ),
      },
    ],
    [],
  );
  const rows = list.data?.rows;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title="Contacts" description="People who have booked a discovery call." />
      <Input
        value={search.q ?? ""}
        placeholder="Search name, email or company"
        aria-label="Search contacts"
        className="sm:max-w-sm"
        onChange={(event) => update({ q: event.target.value, page: 1 })}
      />
      {list.isError && !list.data ? (
        <LoadError title="We couldn't load contacts." onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : (
        <AdminTable
          label="Contacts"
          noun={{ one: "contact", other: "contacts" }}
          columns={columns}
          rows={rows}
          getRowId={(row) => row.id}
          refreshing={list.isPlaceholderData}
          onRowClick={(row) => void navigate({ to: "/admin/contacts/$contactId", params: { contactId: row.id } })}
          pagination={
            list.data
              ? { page: search.page, pageSize: list.data.pageSize, total: list.data.total, onPage: (page) => update({ page }) }
              : undefined
          }
          empty={
            search.q ? (
              <EmptyState
                title="Nothing matches"
                description="Try a different name, email or company."
                action={<Button type="button" size="sm" variant="outline" onClick={() => update({ q: "" })}>Clear search</Button>}
              />
            ) : (
              <EmptyState
                title="No contacts yet"
                description="Share the booking page when you're ready for discovery calls."
                action={
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(`${window.location.origin}/book`)
                        .then(() => toast.success("Booking link copied"))
                        .catch(() => toast.error("Couldn't copy. The link is /book on your site."));
                    }}
                  >
                    Copy booking link
                  </Button>
                }
              />
            )
          }
          mobileRow={(row) => (
            <>
              <span className="truncate font-medium">{row.name}</span>
              <span className="truncate text-xs text-muted-foreground">{row.email}</span>
            </>
          )}
        />
      )}
    </div>
  );
}
