import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { RadioIcon, RefreshCwIcon } from "lucide-react";
import { lazy, Suspense, useCallback, useState } from "react";

import { LoadError } from "@/components/admin/kit/states";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import type { AnalyticsReportInput, Dimension } from "@/lib/analytics/report-input";
import { PageHeader } from "../PageHeader";
import { AnalyticsFilters } from "./AnalyticsFilters";
import { BreakdownPanel } from "./BreakdownPanel";
import { DEVICE_LABELS } from "./copy";
import { countryName, formatTime } from "./format";
import { FunnelPanel } from "./FunnelPanel";
import { BrowserIcon, ChannelIcon, CountryFlag, DeviceIcon, SourceIcon, SystemIcon } from "./icons";
import { KpiStrip } from "./KpiStrip";
import { analyticsReportQuery } from "./queries";
import { RangePicker } from "./RangePicker";
import { ExportMenu } from "./report/ExportMenu";
import { SectionReachPanel } from "./SectionReachPanel";
import type { AnalyticsSearch } from "./search";
import { TrafficPanel } from "./TrafficPanel";

const LiveVisitorsDialog = lazy(() => import("./live/LiveVisitorsDialog"));

/* Stable, so the grids' columns are not rebuilt on every render. */
const sourceIcon = (value: string) => <SourceIcon source={value} />;
const channelIcon = (value: string) => <ChannelIcon channel={value} />;
const countryIcon = (value: string) => <CountryFlag code={value} />;
const deviceIcon = (value: string) => <DeviceIcon device={value} />;
const browserIcon = (value: string) => <BrowserIcon browser={value} />;
const systemIcon = (value: string) => <SystemIcon system={value} />;

type Props = { search: AnalyticsSearch; input: AnalyticsReportInput; canExport?: boolean };

export function AnalyticsPage({ search, input, canExport = false }: Props) {
  const navigate = useNavigate({ from: "/admin/analytics" });
  const query = useQuery(analyticsReportQuery(input));
  const report = query.data;
  const loading = query.isPending;
  // Mounted on first open and kept, so closing still animates; polling stops while closed.
  const [liveOpen, setLiveOpen] = useState(false);
  const [liveMounted, setLiveMounted] = useState(false);
  const openLive = useCallback(() => {
    setLiveMounted(true);
    setLiveOpen(true);
  }, []);
  const online = report?.live ?? 0;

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
            {online > 0 ? (
              <button
                type="button"
                className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={openLive}
              >
                <Badge variant="success-light">{online} on the site now</Badge>
              </button>
            ) : null}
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
            {canExport ? <ExportMenu input={input} previous={report?.previousRange} /> : null}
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
        <LoadError onRetry={() => void query.refetch()} retrying={query.isRefetching} />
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
            { dimension: "source", label: "Source", icon: sourceIcon },
            { dimension: "channel", label: "Channel", icon: channelIcon },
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
          action={
            <Button type="button" variant="outline" size="sm" onClick={openLive}>
              {online > 0 ? (
                <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-success motion-reduce:animate-none" />
              ) : (
                <RadioIcon aria-hidden="true" />
              )}
              Live view
              {online > 0 ? <span className="sr-only">, {online} on the site now</span> : null}
            </Button>
          }
          tabs={[
            { dimension: "country", label: "Country", format: countryName, icon: countryIcon },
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
          { dimension: "device", label: "Device", format: (value) => DEVICE_LABELS[value] ?? value, icon: deviceIcon },
          { dimension: "browser", label: "Browser", icon: browserIcon },
          { dimension: "os", label: "System", icon: systemIcon },
        ]}
        active={input.filters}
        onFilter={setFilter}
      />
      {liveMounted ? (
        <Suspense fallback={null}>
          <LiveVisitorsDialog open={liveOpen} onOpenChange={setLiveOpen} />
        </Suspense>
      ) : null}
    </div>
  );
}

