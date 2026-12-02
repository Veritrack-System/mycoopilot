import { Frame, FrameDescription, FrameFooter, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import type { AnalyticsReport } from "@/functions/analytics";
import { SECTION_LABELS } from "./copy";
import { formatCount, formatPercent } from "./format";

export function SectionReachPanel({ report, loading }: { report: AnalyticsReport | undefined; loading: boolean }) {
  const reach = report?.sections;
  return (
    <Frame spacing="default" className="min-w-0">
      <FrameHeader>
        <FrameTitle>Section reach</FrameTitle>
        <FrameDescription>Share of homepage visits that saw each section.</FrameDescription>
      </FrameHeader>
      <FramePanel>
        {loading || !reach ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} className="h-6 w-full" />
            ))}
          </div>
        ) : reach.homeVisits === 0 ? (
          <p className="text-sm text-muted-foreground">No homepage visits in this period.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {reach.sections.map((row) => (
              <li key={row.section} className="grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-3 text-sm">
                <span className="truncate">{SECTION_LABELS[row.section]}</span>
                <Progress value={Math.round(row.share * 100)} aria-label={`${SECTION_LABELS[row.section]}: ${formatPercent(row.share)}`} />
                <span className="text-right tabular-nums text-muted-foreground">{formatPercent(row.share)}</span>
              </li>
            ))}
          </ul>
        )}
      </FramePanel>
      {report && !loading ? (
        <FrameFooter className="flex-row flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{formatCount(reach?.homeVisits ?? 0)} homepage visits</span>
          <span aria-hidden className="size-1 shrink-0 rounded-full bg-muted-foreground/40" />
          <span>Average scroll depth {report.summary.avgScrollDepth}%</span>
        </FrameFooter>
      ) : null}
    </Frame>
  );
}
