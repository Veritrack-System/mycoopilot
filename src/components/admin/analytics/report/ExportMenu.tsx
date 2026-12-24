import { MoreHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { exportAnalyticsCsv, exportAnalyticsReport } from "@/functions/analytics";
import { formatDay } from "@/lib/date-format";
import { DIMENSIONS, type AnalyticsReportInput } from "@/lib/analytics/report-input";
import { PdfPreviewDialog } from "../../pdf/PdfPreviewDialog";
import { DEVICE_LABELS, DIMENSION_LABELS } from "../copy";
import { countryName } from "../format";

/** The ⋯ beside Refresh: the branded PDF report and the daily CSV, for what's on screen. */
export function ExportMenu({
  input,
  previous,
}: {
  input: AnalyticsReportInput;
  previous?: { from: string; to: string } | undefined;
}) {
  const [open, setOpen] = useState(false);
  const range = rangeWords(input);
  const filters = filterWords(input.filters);
  const stem = `coopilot-website-${input.from}-to-${input.to}`;

  async function build() {
    const [data, { renderAnalyticsReport }] = await Promise.all([
      exportAnalyticsReport({ data: input }),
      import("./render"),
    ]);
    const blob = await renderAnalyticsReport(data, {
      range,
      previous: rangeWords(data.previousRange),
      filters,
    });
    return {
      blob,
      downloaded: "Downloaded the website report",
      phoneNote:
        "Your website report is ready. Phones can't preview a PDF here, so download it to view.",
    };
  }

  function downloadCsv() {
    void exportAnalyticsCsv({ data: input })
      .then((result) => {
        const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${stem}-daily.csv`;
        link.click();
        URL.revokeObjectURL(url);
        toast.success(
          `Downloaded ${result.rows} ${result.rows === 1 ? "row" : "rows"} of daily figures`,
        );
      })
      .catch(() => toast.error("The export didn't work. Try again."));
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            className="shrink-0"
            aria-label="More actions"
          >
            <MoreHorizontalIcon aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}>Export PDF</DropdownMenuItem>
          <DropdownMenuItem onSelect={downloadCsv}>Export CSV</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PdfPreviewDialog
        open={open}
        onOpenChange={setOpen}
        title="Website report"
        description={
          [range, ...filters].join(" · ") +
          (previous ? ` · compared with ${rangeWords(previous)}` : "")
        }
        fileName={`${stem}.pdf`}
        failedHint="Try again. If it keeps failing, download the CSV instead."
        build={build}
      />
    </>
  );
}

/** "25 Nov – 24 Dec 2026", or one day. */
function rangeWords(range: { from: string; to: string }): string {
  const day = (value: string, year: boolean) =>
    formatDay(`${value}T12:00:00Z`, "UTC", { weekday: false, year });
  if (range.from === range.to) return day(range.from, true);
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${day(range.from, !sameYear)} – ${day(range.to, true)}`;
}

function filterWords(filters: AnalyticsReportInput["filters"]): string[] {
  return DIMENSIONS.flatMap((dimension) => {
    const value = filters[dimension];
    if (!value) return [];
    const shown =
      dimension === "country"
        ? countryName(value)
        : dimension === "device"
          ? (DEVICE_LABELS[value] ?? value)
          : value;
    return [`${DIMENSION_LABELS[dimension]} is ${shown}`];
  });
}
