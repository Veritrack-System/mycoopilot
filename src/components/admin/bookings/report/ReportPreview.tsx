import { exportBookingsReport } from "@/functions/bookings";
import { PdfPreviewDialog } from "../../pdf/PdfPreviewDialog";
import type { BookingStatus } from "../status";
import type { ReportScope } from "./types";

type ReportInput = { q?: string; status?: BookingStatus[]; from?: string; to?: string };

/** The bookings PDF for the current filters, in the shared preview dialog. */
export function ReportPreview({
  open,
  onOpenChange,
  input,
  scope,
  fileName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  input: ReportInput;
  scope: ReportScope;
  fileName: string;
}) {
  async function build() {
    const [data, { renderReport }] = await Promise.all([
      exportBookingsReport({ data: input }),
      import("./render"),
    ]);
    const blob = await renderReport(data, scope);
    const count = data.rows.length;
    return {
      blob,
      downloaded: data.truncated
        ? `Downloaded the first ${count} bookings`
        : `Downloaded ${count} bookings`,
      phoneNote: `Your report with ${count} bookings is ready. Phones can't preview a PDF here, so download it to view.`,
    };
  }

  return (
    <PdfPreviewDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Bookings report"
      description={`${scope.range}${scope.filters.length > 0 ? ` · ${scope.filters.join(" · ")}` : ""}`}
      fileName={fileName}
      failedHint="Try again. If it keeps failing, export a CSV instead."
      build={build}
    />
  );
}
