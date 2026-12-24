import { describe, expect, it } from "vitest";

import { sourceRule } from "./sources";

describe("sourceRule", () => {
  it("finds a rule from the label the server applied", () => {
    expect(sourceRule("LinkedIn")?.logo).toBe("linkedin");
    expect(sourceRule("X (Twitter)")?.logo).toBe("x");
  });

  it("matches raw referrer hosts and UTM values like the server does", () => {
    expect(sourceRule("www.google.co.uk")?.label).toBe("Google");
    expect(sourceRule("lnkd.in")?.label).toBe("LinkedIn");
    expect(sourceRule("t.co")?.label).toBe("X (Twitter)");
    expect(sourceRule("Instagram")?.label).toBe("Instagram");
    expect(sourceRule("chat.openai.com")?.channel).toBe("AI");
  });

  it("leaves unknown sites and look-alikes unmatched", () => {
    expect(sourceRule("news.example.com")).toBeUndefined();
    expect(sourceRule("notgoogleish.com")).toBeUndefined();
    expect(sourceRule("box.com")).toBeUndefined();
  });
});
