import { useCallback, useState } from "react";

import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AnalyticsReport } from "@/functions/analytics";
import type { Dimension, ReportFilters } from "@/lib/analytics/report-input";
import { BreakdownGrid } from "./BreakdownGrid";

type ReportDimension = keyof AnalyticsReport["breakdowns"];
export type BreakdownTab = { dimension: ReportDimension; label: string; format?: (value: string) => string };

export function BreakdownPanel({
  title,
  description,
  tabs,
  report,
  loading,
  active,
  onFilter,
}: {
  title: string;
  description: string;
  tabs: BreakdownTab[];
  report: AnalyticsReport | undefined;
  loading: boolean;
  active: ReportFilters;
  onFilter: (dimension: Dimension, value: string | undefined) => void;
}) {
  const [tab, setTab] = useState<ReportDimension>(tabs[0]!.dimension);
  const current = tabs.find((item) => item.dimension === tab) ?? tabs[0]!;
  const rows = report?.breakdowns[current.dimension] ?? [];
  const onRowFilter = useCallback(
    (value: string | undefined) => onFilter(current.dimension, value),
    [current.dimension, onFilter],
  );
  return (
    <Frame spacing="default" className="min-w-0">
      <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <FrameTitle>{title}</FrameTitle>
          <FrameDescription>{description}</FrameDescription>
        </div>
        <Tabs value={tab} onValueChange={(value) => setTab(value as ReportDimension)}>
          <TabsList>
            {tabs.map((item) => (
              <TabsTrigger key={item.dimension} value={item.dimension}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </FrameHeader>
      <FramePanel className="p-0">
        <BreakdownGrid
          key={current.dimension}
          rows={rows}
          label={current.label}
          loading={loading}
          format={current.format}
          activeValue={active[current.dimension]}
          onFilter={onRowFilter}
        />
      </FramePanel>
    </Frame>
  );
}
