import { useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { LoadError } from "@/components/admin/kit/states";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { LiveView } from "@/functions/analytics";
import { cn } from "@/lib/utils";
import { countryName, formatCount, trend } from "../format";
import { TrendBadge } from "../KpiStrip";
import { liveViewQuery } from "./queries";
import { placeLabel } from "./labels";
import { WorldMap } from "./WorldMap";

type Props = { open: boolean; onOpenChange: (open: boolean) => void };

/** Who is on the site now. Lazy-loaded the first time someone opens it. */
export default function LiveVisitorsDialog({ open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Live visitors</DialogTitle>
          <DialogDescription>Updates every 15 seconds while this is open.</DialogDescription>
        </DialogHeader>
        {open ? <LiveBody /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LiveBody() {
  const query = useQuery(liveViewQuery());
  const visible = usePageVisible();
  const view = query.data;

  let content;
  if (query.isPending) content = <LiveSkeleton />;
  else if (query.isError && !view)
    content = (
      <LoadError
        description="The live figures didn't load."
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  else if (view) content = <LiveContent view={view} live={visible && !query.isError} />;

  // Taller than a phone screen once stacked, so the body scrolls inside the dialog.
  return <div className="-mx-1 max-h-[calc(100svh-9rem)] overflow-y-auto px-1">{content}</div>;
}

function LiveContent({ view, live }: { view: LiveView; live: boolean }) {
  const quiet = view.window === "day";
  const empty = quiet && view.arrivals.length === 0;
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <section aria-label="Right now" className="flex min-w-0 flex-col gap-6">
        <Pulse view={view} live={live} />
        <WorldMap places={view.places} />
      </section>
      <section
        aria-label="Where visitors came from"
        className="flex min-w-0 flex-col gap-6 md:border-l md:pl-6"
      >
        {empty ? (
          <NoVisits />
        ) : (
          <>
            <Breakdowns view={view} />
            <Arrivals view={view} />
          </>
        )}
      </section>
    </div>
  );
}

function Pulse({ view, live }: { view: LiveView; live: boolean }) {
  const change = trend(view.online, view.onlineBefore, { kind: "count" });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Right now</h3>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span
            aria-hidden="true"
            className={cn(
              "size-2 rounded-full",
              live
                ? "animate-pulse bg-success motion-reduce:animate-none"
                : "bg-muted-foreground/50",
            )}
          />
          {live ? "Live" : "Paused"}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-4xl font-semibold tracking-tight tabular-nums">
            {formatCount(view.online)}
          </span>
          <span className="text-sm text-muted-foreground">
            {view.online === 1 ? "visitor" : "visitors"} online
          </span>
          {change ? (
            <span className="flex items-center gap-1.5 self-center">
              <TrendBadge trend={change} versus="vs 30 minutes ago" />
              <span aria-hidden="true" className="text-xs text-muted-foreground">
                vs 30 min ago
              </span>
            </span>
          ) : null}
        </div>
        {view.online === 0 ? (
          <p className="text-xs text-muted-foreground">{quietNote(view)}</p>
        ) : null}
      </div>
      <MinuteBars minutes={view.minutes} />
    </div>
  );
}

function MinuteBars({ minutes }: { minutes: number[] }) {
  const most = Math.max(1, ...minutes);
  const total = minutes.reduce((sum, count) => sum + count, 0);
  return (
    <figure className="flex flex-col gap-2">
      <div aria-hidden="true" className="flex h-12 items-end gap-1">
        {minutes.map((count, index) => (
          <div
            key={index}
            className={cn(
              "min-w-0 flex-1 rounded-full",
              index === minutes.length - 1
                ? "bg-chart-1"
                : count > 0
                  ? "bg-chart-1/55"
                  : "bg-muted-foreground/20",
            )}
            style={{ height: `${Math.max(14, (count / most) * 100)}%` }}
          />
        ))}
      </div>
      <figcaption className="flex justify-between text-xs text-muted-foreground">
        <span className="sr-only">
          {total === 0
            ? "No visitors in the last 30 minutes."
            : `Visitors per minute over the last 30 minutes, busiest minute ${most}.`}
        </span>
        <span aria-hidden="true">30 min ago</span>
        <span aria-hidden="true">Now</span>
      </figcaption>
    </figure>
  );
}

type Tab = "pages" | "referrers" | "countries";
const TABS: { value: Tab; label: string }[] = [
  { value: "pages", label: "Pages" },
  { value: "referrers", label: "Referrers" },
  { value: "countries", label: "Countries" },
];

function Breakdowns({ view }: { view: LiveView }) {
  const [tab, setTab] = useState<Tab>("pages");
  const windowWords = view.window === "recent" ? "Last 30 minutes" : "Last 24 hours";
  return (
    <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="gap-4">
      <TabsList className="w-full">
        {TABS.map((item) => (
          <TabsTrigger key={item.value} value={item.value}>
            {item.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {TABS.map((item) => (
        <TabsContent key={item.value} value={item.value} className="flex flex-col gap-2">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{windowWords}</span>
            <span>Visitors</span>
          </div>
          <ShareList tab={item.value} rows={view[item.value]} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

function ShareList({ tab, rows }: { tab: Tab; rows: LiveView["pages"] }) {
  if (rows.length === 0) return <p className="py-2 text-sm text-muted-foreground">Nothing yet.</p>;
  const most = Math.max(1, ...rows.map((row) => row.visitors));
  return (
    <ol className="flex flex-col gap-1.5">
      {rows.map((row) => (
        <li
          key={row.key}
          className="relative isolate flex min-h-9 items-center justify-between gap-3 overflow-hidden rounded-full px-3 text-sm"
        >
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 -z-10 rounded-full bg-chart-1/15"
            style={{ width: `${Math.max(12, (row.visitors / most) * 100)}%` }}
          />
          <span className="flex min-w-0 items-center gap-2">
            {tab === "countries" && row.key ? <CountryCode code={row.key} /> : null}
            <span className={cn("truncate", tab === "pages" && "font-mono")}>
              {rowLabel(tab, row.key)}
            </span>
          </span>
          <span className="font-medium tabular-nums">{formatCount(row.visitors)}</span>
        </li>
      ))}
    </ol>
  );
}

function Arrivals({ view }: { view: LiveView }) {
  if (view.arrivals.length === 0) return null;
  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      <h3 className="text-xs text-muted-foreground">Latest arrivals</h3>
      <ul className="flex flex-col gap-3">
        {view.arrivals.map((arrival) => {
          const fresh = Date.parse(view.now) - Date.parse(arrival.at) < 5 * 60_000;
          return (
            <li
              key={`${arrival.at}${arrival.path}`}
              className="flex min-w-0 items-center gap-2 text-sm"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  fresh ? "bg-success" : "bg-muted-foreground/40",
                )}
              />
              {arrival.country ? <CountryCode code={arrival.country} /> : null}
              <span className="shrink-0 font-medium">
                {arrival.city ?? (arrival.country ? countryName(arrival.country) : "Unknown")}
              </span>
              <span className="min-w-0 truncate text-muted-foreground">
                <span className="font-mono">{arrival.path}</span> from{" "}
                {arrival.referrer ?? "Direct"}
              </span>
              <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                {ago(arrival.at, view.now, true)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CountryCode({ code }: { code: string }) {
  return (
    <Badge variant="outline" className="shrink-0 font-mono" title={countryName(code)}>
      {code}
    </Badge>
  );
}

function NoVisits() {
  return (
    <Empty className="flex-none">
      <EmptyHeader>
        <EmptyTitle>No visits in the last 24 hours</EmptyTitle>
        <EmptyDescription>
          Share the site and visitors will appear here as they arrive.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button type="button" variant="outline" onClick={copySiteLink}>
          Copy site link
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function LiveSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="aspect-[360/142] w-full" />
      </div>
      <div className="flex flex-col gap-3 md:border-l md:pl-6">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-9" style={{ width: `${100 - index * 14}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Under a zero: when someone last came by, and which window the lists cover. */
function quietNote(view: LiveView): string {
  const last = view.arrivals[0];
  const seen = last
    ? `Last visit ${ago(last.at, view.now)} from ${placeLabel(last)}.`
    : view.lastSeenAt
      ? `Last visit ${ago(view.lastSeenAt, view.now)}.`
      : "No visits recorded yet.";
  return view.window === "day" && last ? `${seen} Showing the last 24 hours.` : seen;
}

function rowLabel(tab: Tab, key: string): string {
  if (tab === "referrers") return key || "Direct";
  if (tab === "countries") return key ? countryName(key) : "Unknown";
  return key;
}

/** "now", "4 min", "3 h", "2 days", measured against the server's clock. */
function ago(iso: string, nowIso: string, short = false): string {
  const minutes = Math.max(0, Math.floor((Date.parse(nowIso) - Date.parse(iso)) / 60_000));
  if (minutes < 1) return short ? "now" : "just now";
  const unit =
    minutes < 60
      ? `${minutes} min`
      : minutes < 48 * 60
        ? `${Math.floor(minutes / 60)} h`
        : `${Math.floor(minutes / 1440)} days`;
  return short ? unit : `${unit} ago`;
}

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** Polling stops while the tab is hidden, so the indicator says Paused. */
function usePageVisible() {
  return useSyncExternalStore(
    subscribeVisibility,
    () => document.visibilityState === "visible",
    () => true,
  );
}

function copySiteLink() {
  void navigator.clipboard
    .writeText(window.location.origin)
    .then(() => toast.success("Site link copied"))
    .catch(() => toast.error("Couldn't copy the link."));
}
