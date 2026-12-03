import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { RefreshCwIcon } from "lucide-react";
import { useCallback } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { AnalyticsReportInput, Dimension } from "@/lib/analytics/report-input";
import { PageHeader } from "../PageHeader";
import { AnalyticsFilters } from "./AnalyticsFilters";
import { BreakdownPanel } from "./BreakdownPanel";
import { DEVICE_LABELS } from "./copy";
import { countryName, formatTime } from "./format";
import { FunnelPanel } from "./FunnelPanel";
import { KpiStrip } from "./KpiStrip";
import { analyticsReportQuery } from "./queries";
import { RangePicker } from "./RangePicker";
import { SectionReachPanel } from "./SectionReachPanel";
import type { AnalyticsSearch } from "./search";
import { TrafficPanel } from "./TrafficPanel";

type Props = { search: AnalyticsSearch; input: AnalyticsReportInput };

export function AnalyticsPage({ search, input }: Props) {
  const navigate = useNavigate({ from: "/admin/analytics" });
  const query = useQuery(analyticsReportQuery(input));
  const report = query.data;
  const loading = query.isPending;

  const setFilter = useCallback(
    (dimension: Dimension, value: string | undefined) => void navigate({ search: (prev) => ({ ...prev, [dimension]: value }) }),
    [navigate],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Analytics"
        description="How people find the site and book a call."
        actions={
          <>
            {report && report.live > 0 ? <Badge variant="success-light">{report.live} on the site now</Badge> : null}
            <RangePicker search={search} range={input} />
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="shrink-0"
              aria-label="Refresh"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <RefreshCwIcon aria-hidden="true" />
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <AnalyticsFilters
          search={search}
          report={report}
          onChange={(next) => void navigate({ search: (prev) => ({ ...prev, ...next }) })}
        />
        {report ? (
          <p className="text-xs text-muted-foreground" role="status">
            Updated {formatTime(report.generatedAt)}
          </p>
        ) : null}
      </div>

      {query.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Analytics didn't load</AlertTitle>
          <AlertDescription>Check your connection and try again.</AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      {report && !report.property.trackingEnabled ? (
        <Alert variant="warning" role="status">
          <AlertTitle>Tracking is off</AlertTitle>
          <AlertDescription>No new visits are being recorded. Existing data is still shown.</AlertDescription>
        </Alert>
      ) : null}

      <KpiStrip report={report} loading={loading} />
      <TrafficPanel report={report} loading={loading} onShowLast30={() => void navigate({ search: {} })} />

      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <BreakdownPanel
          title="Sources"
          description="Where visits came from."
          report={report}
          loading={loading}
          tabs={[
            { dimension: "source", label: "Source" },
            { dimension: "channel", label: "Channel" },
            { dimension: "campaign", label: "Campaign" },
          ]}
          active={input.filters}
          onFilter={setFilter}
        />
        <BreakdownPanel
          title="Location"
          description="Approximate, from the network."
          report={report}
          loading={loading}
          tabs={[
            { dimension: "country", label: "Country", format: countryName },
            { dimension: "region", label: "Region" },
            { dimension: "city", label: "City" },
          ]}
          active={input.filters}
          onFilter={setFilter}
        />
      </div>

      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <FunnelPanel report={report} loading={loading} />
        <SectionReachPanel report={report} loading={loading} />
      </div>

      <BreakdownPanel
        title="Devices"
        description="What people used to visit."
        report={report}
        loading={loading}
        tabs={[
          { dimension: "device", label: "Device", format: (value) => DEVICE_LABELS[value] ?? value },
          { dimension: "browser", label: "Browser" },
          { dimension: "os", label: "System" },
        ]}
        active={input.filters}
        onFilter={setFilter}
      />
    </div>
  );
}

/** Signed-in member without `analytics.read`. */
export function AnalyticsNoPermission() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>No access to analytics</EmptyTitle>
        <EmptyDescription>Ask the workspace owner to give your role “View analytics”.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild variant="outline" size="sm">
          <Link to="/admin">Back to workspace</Link>
        </Button>
      </EmptyContent>
    </Empty>
  );
}
