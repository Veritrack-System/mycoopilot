import { Badge } from "@/components/reui/badge";
import { Frame, FrameDescription, FrameFooter, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { AnalyticsReport } from "@/functions/analytics";
import { PLACEMENT_LABELS } from "./copy";
import { formatCount, formatPercent } from "./format";

export function FunnelPanel({ report, loading }: { report: AnalyticsReport | undefined; loading: boolean }) {
  const funnel = report?.funnel;
  return (
    <Frame spacing="default" className="min-w-0">
      <FrameHeader>
        <FrameTitle>Booking funnel</FrameTitle>
        <FrameDescription>From the booking page to a confirmed call.</FrameDescription>
      </FrameHeader>
      <FramePanel>
        {loading || !funnel ? (
          <div className="flex flex-col gap-4">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        ) : funnel.steps[0]?.visits === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody opened the booking page in this period.</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {funnel.steps.map((step, index) => {
              const previous = index > 0 ? funnel.steps[index - 1]!.visits : step.visits;
              const lost = previous - step.visits;
              return (
                <li key={step.event} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-medium">{step.label}</span>
                    <span className="flex items-center gap-2 tabular-nums">
                      {formatCount(step.visits)}
                      <span aria-hidden className="size-1 shrink-0 rounded-full bg-muted-foreground/40" />
                      <span className="text-muted-foreground">{formatPercent(step.shareOfFirst)}</span>
                    </span>
                  </div>
                  <Progress value={Math.round(step.shareOfFirst * 100)} aria-label={`${step.label}: ${formatPercent(step.shareOfFirst)}`} />
                  {index > 0 && lost > 0 ? (
                    <span className="text-xs text-muted-foreground">{formatCount(lost)} dropped off</span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </FramePanel>
      {funnel && !loading ? (
        <FrameFooter className="flex-row flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {formatCount(funnel.ctaVisits)} visits clicked “Book a discovery call”
          </span>
          {funnel.placements.map((item) => (
            <Badge key={item.placement} variant="outline">
              {PLACEMENT_LABELS[item.placement] ?? item.placement} {formatCount(item.visits)}
            </Badge>
          ))}
        </FrameFooter>
      ) : null}
    </Frame>
  );
}
