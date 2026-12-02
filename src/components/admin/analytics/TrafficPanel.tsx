import { lazy, Suspense, useState } from "react";

import { Frame, FrameDescription, FrameFooter, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { AnalyticsReport } from "@/functions/analytics";
import { bucketLabel } from "./format";
import { SeriesTable, type TrafficRow } from "./SeriesTable";

const TrafficChart = lazy(() => import("./TrafficChart"));

const METRICS = {
  visitors: "Visitors",
  visits: "Visits",
  pageviews: "Pageviews",
  conversions: "Calls booked",
} as const;
type Metric = keyof typeof METRICS;

const chartSkeleton = <Skeleton className="h-64 w-full" />;

export function TrafficPanel({
  report,
  loading,
  onShowLast30,
}: {
  report: AnalyticsReport | undefined;
  loading: boolean;
  onShowLast30: () => void;
}) {
  const [metric, setMetric] = useState<Metric>("visitors");
  const [asTable, setAsTable] = useState(false);
  const interval = report?.series.interval ?? "day";
  const rows: TrafficRow[] = (report?.series.points ?? []).map((point) => ({
    key: point.bucket,
    label: bucketLabel(point.bucket, interval),
    value: point[metric],
  }));
  const empty = !loading && report !== undefined && report.summary.visits === 0;
  const per = interval === "hour" ? "by hour" : "by day";

  return (
    <Frame spacing="default">
      <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <FrameTitle>Traffic</FrameTitle>
          <FrameDescription>{interval === "hour" ? "By hour." : "By day."}</FrameDescription>
        </div>
        {/* Four options are wider than a phone: scroll them rather than the page. */}
        <div className="max-w-full overflow-x-auto">
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={metric}
            onValueChange={(value) => value && setMetric(value as Metric)}
            aria-label="Chart metric"
          >
            {(Object.keys(METRICS) as Metric[]).map((key) => (
              <ToggleGroupItem key={key} value={key}>
                {METRICS[key]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </FrameHeader>
      <FramePanel>
        {loading ? (
          chartSkeleton
        ) : empty ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No visits in this period</EmptyTitle>
              <EmptyDescription>Try a longer range, or check that tracking is on.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button type="button" variant="outline" size="sm" onClick={onShowLast30}>
                Show last 30 days
              </Button>
            </EmptyContent>
          </Empty>
        ) : asTable ? (
          <SeriesTable rows={rows} label={METRICS[metric]} />
        ) : (
          <Suspense fallback={chartSkeleton}>
            <TrafficChart rows={rows} label={METRICS[metric]} ariaLabel={`${METRICS[metric]} ${per}`} />
          </Suspense>
        )}
      </FramePanel>
      <FrameFooter className="flex-row justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={() => setAsTable((value) => !value)} disabled={loading || empty}>
          {asTable ? "View as chart" : "View as table"}
        </Button>
      </FrameFooter>
    </Frame>
  );
}
