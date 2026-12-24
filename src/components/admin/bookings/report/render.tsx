import { pdf } from "@react-pdf/renderer";

import { registerReportFonts } from "../../pdf/fonts";
import { BookingsReport } from "./BookingsReport";
import type { ReportData, ReportScope } from "./types";

/** Lays out the report in the browser. Loaded on demand: the PDF engine is large. */
export async function renderReport(data: ReportData, scope: ReportScope): Promise<Blob> {
  const origin = window.location.origin;
  registerReportFonts(origin);
  return pdf(<BookingsReport data={data} scope={scope} origin={origin} />).toBlob();
}
