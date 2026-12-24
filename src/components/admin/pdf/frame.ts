import { StyleSheet } from "@react-pdf/renderer";

import { INK } from "./brand";

/** Shared page and body for the admin's branded PDF reports. */
export const frame = StyleSheet.create({
  page: {
    fontFamily: "Eudoxus",
    fontSize: 9,
    color: INK,
    backgroundColor: "#ffffff",
    // Later pages need a top margin; the first page's hero pulls itself back up over it.
    paddingTop: 32,
    paddingBottom: 56,
    paddingHorizontal: 0,
  },
  body: { paddingHorizontal: 36 },
});
