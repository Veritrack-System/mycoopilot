import { Font } from "@react-pdf/renderer";

let ready = false;

/**
 * Registers the site's Eudoxus Sans once, from its own origin. Static weights live in
 * /fonts/pdf because the PDF engine can't pick weights out of the variable file.
 */
export function registerReportFonts(origin: string) {
  if (ready) return;
  Font.register({
    family: "Eudoxus",
    fonts: [
      { src: `${origin}/fonts/pdf/eudoxus-sans-400.ttf`, fontWeight: 400 },
      { src: `${origin}/fonts/pdf/eudoxus-sans-500.ttf`, fontWeight: 500 },
      { src: `${origin}/fonts/pdf/eudoxus-sans-700.ttf`, fontWeight: 700 },
    ],
  });
  // Keep words whole: names, emails and page paths read badly when hyphenated.
  Font.registerHyphenationCallback((word) => [word]);
  ready = true;
}
