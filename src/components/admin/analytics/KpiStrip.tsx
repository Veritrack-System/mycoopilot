import { InfoIcon, TrendingDownIcon, TrendingUpIcon } from "lucide-react";

import { Badge } from "@/components/reui/badge";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { AnalyticsReport } from "@/functions/analytics";
import { METRIC_HELP } from "./copy";
import { formatCount, formatDuration, formatPercent, trend, type Trend } from "./format";

type Summary = AnalyticsReport["summary"];
type Kpi = {
  key: string;
  label: string;
  help: string;
  value: (summary: Summary) => string;
  raw: (summary: Summary) => number;
  kind: "count" | "rate" | "duration";
  higherIsBetter?: boolean;
};

const KPIS: Kpi[] = [
  { key: "visitors", label: "Visitors", help: METRIC_HELP.visitors, value: (s) => formatCount(s.visitors), raw: (s) => s.visitors, kind: "count" },
  { key: "visits", label: "Visits", help: METRIC_HELP.visits, value: (s) => formatCount(s.visits), raw: (s) => s.visits, kind: "count" },
  {
    key: "bounce",
    label: "Bounce rate",
    help: METRIC_HELP.bounceRate,
    value: (s) => formatPercent(s.bounceRate),
    raw: (s) => s.bounceRate,
    kind: "rate",
    higherIsBetter: false,
  },
  {
    key: "engaged",
    label: "Time engaged",
    help: METRIC_HELP.engaged,
    value: (s) => formatDuration(s.medianEngagedMs),
    raw: (s) => s.medianEngagedMs,
    kind: "duration",
  },
  { key: "booked", label: "Calls booked", help: METRIC_HELP.conversions, value: (s) => formatCount(s.conversions), raw: (s) => s.conversions, kind: "count" },
  {
    key: "rate",
    label: "Booking rate",
    help: METRIC_HELP.conversionRate,
    value: (s) => formatPercent(s.conversionRate),
    raw: (s) => s.conversionRate,
    kind: "rate",
  },
];

export function KpiStrip({ report, loading }: { report: AnalyticsReport | undefined; loading: boolean }) {
  return (
    <Frame spacing="default">
      <FramePanel>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3 xl:grid-cols-6">
          {KPIS.map((kpi) => (
            <KpiItem key={kpi.key} kpi={kpi} report={report} loading={loading} />
          ))}
        </dl>
      </FramePanel>
    </Frame>
  );
}

function KpiItem({ kpi, report, loading }: { kpi: Kpi; report: AnalyticsReport | undefined; loading: boolean }) {
  const change = report
    ? trend(kpi.raw(report.summary), kpi.raw(report.previous), {
        kind: kpi.kind,
        ...(kpi.higherIsBetter === false ? { higherIsBetter: false } : {}),
      })
    : null;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="flex items-center gap-1 text-xs text-muted-foreground">
        {kpi.label}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="rounded-full text-muted-foreground transition-colors hover:text-foreground"
              aria-label={`About ${kpi.label}`}
            >
              <InfoIcon className="size-4" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{kpi.help}</TooltipContent>
        </Tooltip>
      </dt>
      <dd className="flex flex-wrap items-center gap-2">
        {loading || !report ? (
          <Skeleton className="h-8 w-20" />
        ) : (
          <>
            <span className="text-2xl font-semibold tracking-tight tabular-nums">{kpi.value(report.summary)}</span>
            {change ? <TrendBadge trend={change} /> : null}
          </>
        )}
      </dd>
    </div>
  );
}

export function TrendBadge({ trend: change, versus = "vs previous period" }: { trend: Trend; versus?: string }) {
  const variant = change.tone === "good" ? "success-light" : change.tone === "bad" ? "destructive-light" : "outline";
  const Icon = change.direction === "down" ? TrendingDownIcon : TrendingUpIcon;
  return (
    <Badge variant={variant}>
      {change.direction === "flat" ? null : <Icon aria-hidden="true" />}
      <span className="tabular-nums">{change.label}</span>
      <span className="sr-only">{versus}</span>
    </Badge>
  );
}
