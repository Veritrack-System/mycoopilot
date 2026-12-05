import { describe, expect, it } from "vitest";

import { EXPORT_LIMIT, buildCsv, csvField } from "./csv";

describe("booking csv", () => {
  it("escapes a leading equals sign", () => {
    expect(csvField("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvField("+1")).toBe("'+1");
    expect(csvField("-1")).toBe("'-1");
    expect(csvField("@cmd")).toBe("'@cmd");
  });

  it("keeps at most the row limit", () => {
    const rows = Array.from({ length: EXPORT_LIMIT + 2 }, (_, index) => [String(index)]);
    const result = buildCsv(["n"], rows);
    expect(result.truncated).toBe(true);
    expect(result.count).toBe(EXPORT_LIMIT);
    expect(result.csv.split("\n")).toHaveLength(EXPORT_LIMIT + 1);
  });
});