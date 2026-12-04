import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { PageHeader } from "@/components/admin/PageHeader";
import { formatHostTime } from "@/components/admin/bookings/format";
import { StatusBadge } from "@/components/admin/bookings/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { overviewQuery } from "./queries";

export function OverviewPage() {
  const query = useQuery(overviewQuery());
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-10" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Overview didn't load</AlertTitle>
        <AlertDescription>Check your connection and try again.</AlertDescription>
        <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </Alert>
    );
  }

  const data = query.data;
  const cards = [
    data.week ? { label: "Calls this week", value: String(data.week.booked) } : null,
    data.needsReview ? { label: "Needs review", value: String(data.needsReview.count) } : null,
    data.traffic ? { label: "Visitors, 7 days", value: String(data.traffic.visitors) } : null,
    data.traffic ? { label: "Booking rate", value: `${Math.round(data.traffic.rate * 100)}%` } : null,
  ].filter((card): card is { label: string; value: string } => card !== null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Overview" description="What needs you today." />
      {cards.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {cards.map((card) => (
            <Card key={card.label} size="sm">
              <CardHeader>
                <CardTitle>{card.label}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm">{card.value}</p>
              </CardContent>
            </Card>
          ))}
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
              <>
                <div className="hidden flex-col gap-3 md:flex">
                  {data.upcoming.rows.map((row) => (
                    <Link key={row.id} to="/admin/bookings/$bookingId" params={{ bookingId: row.id }} className="flex items-center justify-between gap-3 text-sm">
                      <span>{formatHostTime(row.startAt, row.hostTimezone)}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {row.attendeeName}
                        {row.company ? ` · ${row.company}` : ""}
                      </span>
                      <StatusBadge status={row.status} />
                    </Link>
                  ))}
                </div>
                <div className="flex flex-col gap-3 md:hidden">
                  {data.upcoming.rows.map((row) => (
                    <Link key={row.id} to="/admin/bookings/$bookingId" params={{ bookingId: row.id }} className="flex flex-col gap-1 text-sm">
                      <span>{formatHostTime(row.startAt, row.hostTimezone)}</span>
                      <span>{row.attendeeName}</span>
                      <StatusBadge status={row.status} />
                    </Link>
                  ))}
                </div>
              </>
            )}
          </FramePanel>
        </Frame>
      ) : null}
      {data.calendar && data.calendar.status !== "connected" ? (
        <Alert variant="warning">
          <AlertTitle>{data.calendar.status === "reconnect_required" ? "Calendar needs reconnecting" : "Calendar isn't connected"}</AlertTitle>
          <AlertDescription>
            {data.calendar.email ? `${data.calendar.email} can't be read until it's connected again.` : "Connect Google Calendar so bookings can check busy time."}
          </AlertDescription>
          <Button type="button" size="sm" variant="outline" asChild>
            <a href="/connect">Connect</a>
          </Button>
        </Alert>
      ) : null}
    </div>
  );
}
