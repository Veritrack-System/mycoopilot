import { pdf } from "@react-pdf/renderer";

import type { AnalyticsExport } from "@/functions/analytics";
import { registerReportFonts } from "../../pdf/fonts";
import { AnalyticsReport, type ReportScope } from "./AnalyticsReport";

/** Lays out the website report in the browser. Loaded on demand: the PDF engine is large. */
export async function renderAnalyticsReport(
  data: AnalyticsExport,
  scope: ReportScope,
): Promise<Blob> {
  const origin = window.location.origin;
  registerReportFonts(origin);
  return pdf(<AnalyticsReport data={data} scope={scope} origin={origin} />).toBlob();
}
