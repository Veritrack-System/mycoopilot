import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/PageHeader";
import { formatHostTime } from "@/components/admin/bookings/format";
import { StatusBadge } from "@/components/admin/bookings/status";
import { LoadError } from "@/components/admin/kit/states";
import { StatCard, StatCardSkeleton } from "@/components/admin/kit/StatCard";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { overviewQuery } from "./queries";

export function OverviewPage() {
  const query = useQuery(overviewQuery());
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Overview" description="What needs you today." />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Overview" description="What needs you today." />
        <LoadError
          title="We couldn't load the overview."
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      </div>
    );
  }

  const data = query.data;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Overview" description="What needs you today." />
      {data.week || data.needsReview || data.traffic ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {data.week ? (
            <StatCard
              label="Calls this week"
              value={String(data.week.booked)}
              hint={data.week.cancelled > 0 ? `${data.week.cancelled} cancelled` : undefined}
              to="/admin/bookings"
              search={{ page: 1, sort: "start_asc" }}
            />
          ) : null}
          {data.needsReview ? (
            <StatCard
              label="Needs review"
              value={String(data.needsReview.count)}
              hint={data.needsReview.count > 0 ? "Open to fix" : "All clear"}
              to="/admin/bookings"
              search={{ page: 1, sort: "start_asc", status: "needs_review" }}
            />
          ) : null}
          {data.traffic ? (
            <StatCard
              label="Visitors, 7 days"
              value={String(data.traffic.visitors)}
              to="/admin/analytics"
            />
          ) : null}
          {data.traffic ? (
            <StatCard
              label="Booking rate"
              value={`${Math.round(data.traffic.rate * 100)}%`}
              hint={`${data.traffic.bookings} booked`}
            />
          ) : null}
        </div>
      ) : null}
      {data.upcoming ? (
        <Frame spacing="sm">
          <FrameHeader className="flex-row items-center justify-between">
            <FrameTitle>Next calls</FrameTitle>
            <Button type="button" size="sm" variant="outline" asChild>
              <Link to="/admin/bookings" search={{ page: 1, sort: "start_asc" }}>
                View all
              </Link>
            </Button>
          </FrameHeader>
          <FramePanel>
            {data.upcoming.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No upcoming calls.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.upcoming.rows.map((row) => (
                  <li key={row.id}>
                    <Link
                      to="/admin/bookings/$bookingId"
                      params={{ bookingId: row.id }}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="min-w-0 truncate">
                        {formatHostTime(row.startAt, row.hostTimezone)}
                        {" · "}
                        {row.attendeeName}
                        {row.company ? ` · ${row.company}` : ""}
                      </span>
                      <StatusBadge status={row.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </FramePanel>
        </Frame>
      ) : null}
      {data.calendar && data.calendar.status !== "connected" ? (
        <Alert variant="warning">
          <AlertTitle>
            {data.calendar.status === "reconnect_required"
              ? "Calendar needs reconnecting"
              : "Calendar isn't connected"}
          </AlertTitle>
          <AlertDescription>
            {data.calendar.email
              ? `${data.calendar.email} can't be read until it's connected again.`
              : "Connect Google Calendar so bookings can check busy time."}
          </AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" asChild>
              <a href="/api/integrations/google/start?return=admin">Connect</a>
            </Button>
          </AlertAction>
        </Alert>
      ) : null}
    </div>
  );
}
