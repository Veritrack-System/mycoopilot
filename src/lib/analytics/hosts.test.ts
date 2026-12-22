import { describe, expect, it } from "vitest";

import { normalizeHost } from "./hosts";

describe("normalizeHost", () => {
  it("accepts hosts a page can be served from", () => {
    expect(normalizeHost("mycoopilot.com")).toBe("mycoopilot.com");
    expect(normalizeHost(" WWW.MyCoopilot.com ")).toBe("www.mycoopilot.com");
    expect(normalizeHost("mycoopilot.vercel.app")).toBe("mycoopilot.vercel.app");
    expect(normalizeHost("localhost:8080")).toBe("localhost:8080");
    expect(normalizeHost("127.0.0.1:8080")).toBe("127.0.0.1:8080");
  });

  it("refuses entries that could never match a visit", () => {
    for (const value of [
      "",
      "https://mycoopilot.com",
      "mycoopilot.com/",
      "*.vercel.app",
      "foo",
      "my coopilot.com",
      "-bad.com",
      "mycoopilot.com.",
      "mycoopilot.com:0",
      "mycoopilot.com:70000",
      "mycoopilot.com:abc",
      "user@mycoopilot.com",
      "mycoopilot.com?x=1",
    ]) {
      expect(normalizeHost(value), value).toBeNull();
    }
  });
});
