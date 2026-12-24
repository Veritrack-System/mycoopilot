import { Font, pdf } from "@react-pdf/renderer";

import { BookingsReport } from "./BookingsReport";
import type { ReportData, ReportScope } from "./types";

/** Lays out the report in the browser. Loaded on demand: the PDF engine is large. */
export async function renderReport(data: ReportData, scope: ReportScope): Promise<Blob> {
  const origin = window.location.origin;
  registerReportFonts(origin);
  return pdf(<BookingsReport data={data} scope={scope} origin={origin} />).toBlob();
}

let fontsReady = false;

/** Registers the brand font once, from the site's own origin. */
function registerReportFonts(origin: string) {
  if (fontsReady) return;
  Font.register({
    family: "Eudoxus",
    fonts: [
      { src: `${origin}/fonts/pdf/eudoxus-sans-400.ttf`, fontWeight: 400 },
      { src: `${origin}/fonts/pdf/eudoxus-sans-500.ttf`, fontWeight: 500 },
      { src: `${origin}/fonts/pdf/eudoxus-sans-700.ttf`, fontWeight: 700 },
    ],
  });
  // Keep words whole: names and emails read badly when hyphenated.
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}
