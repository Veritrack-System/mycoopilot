import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Sent = {
  v: number;
  p: string;
  events: {
    n: string;
    u: string;
    r?: string;
    utm?: Record<string, string>;
    props?: Record<string, unknown>;
  }[];
};

let stop: (() => void) | undefined;

/** Each test gets a fresh collector module (it keeps per-page-load state). */
async function freshCollector() {
  stop?.();
  vi.resetModules();
  const collector = await import("./collector");
  stop = collector.stopAnalytics;
  return collector;
}

function sentBatches(beacon: ReturnType<typeof vi.fn>): Sent[] {
  return beacon.mock.calls.map(
    ([, blob]) => JSON.parse((blob as Blob & { __text: string }).__text) as Sent,
  );
}

describe("analytics collector", () => {
  let beacon: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    // jsdom's Blob cannot be read synchronously; keep the text alongside it.
    vi.stubGlobal(
      "Blob",
      class {
        __text: string;
        constructor(parts: string[]) {
          this.__text = parts.join("");
        }
      },
    );
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    Object.defineProperty(navigator, "globalPrivacyControl", {
      value: undefined,
      configurable: true,
    });
    vi.stubGlobal("requestAnimationFrame", (callback: () => void) => setTimeout(callback, 0));
    document.body.innerHTML = `
      <section id="hero"></section>
      <a href="/book" data-cta="hero">Book a discovery call</a>
      <a href="https://www.linkedin.com/in/someone">LinkedIn</a>`;
    window.history.replaceState(null, "", "/?utm_source=LinkedIn&utm_campaign=launch");
    sessionStorage.clear();
  });

  afterEach(() => {
    stop?.();
    stop = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sends a pageview with campaign tags, then clicks, in one batch on page hide", async () => {
    const { startAnalytics, track } = await freshCollector();
    track("booking_opened", { mode: "page" }); // before start: held, sent after the pageview
    startAnalytics();
    document.querySelector<HTMLElement>("[data-cta]")!.click();
    document.querySelector<HTMLElement>("a[href^='https']")!.click();
    window.dispatchEvent(new Event("pagehide"));

    const [batch] = sentBatches(beacon);
    expect(batch?.p).toBe("cp_web");
    expect(batch?.events.map((event) => event.n)).toEqual([
      "pageview",
      "booking_opened",
      "discovery_call_clicked",
      "outbound_clicked",
      "engagement", // leaving the page reports scroll depth and active time
    ]);
    expect(batch?.events[0]).toMatchObject({
      u: "/",
      utm: { source: "LinkedIn", campaign: "launch" },
    });
    expect(batch?.events[2]?.props).toEqual({ placement: "hero" });
    expect(batch?.events[3]?.props).toEqual({ host: "linkedin.com" });
  });

  it("flushes on its own after a short delay", async () => {
    const { startAnalytics } = await freshCollector();
    startAnalytics();
    expect(beacon).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(sentBatches(beacon)[0]?.events[0]?.n).toBe("pageview");
  });

  it("never sends a manage-link token", async () => {
    window.history.replaceState(null, "", "/book/manage/SECRET-token-123?new=1");
    const { startAnalytics } = await freshCollector();
    startAnalytics();
    vi.advanceTimersByTime(10_000);
    expect(JSON.stringify(sentBatches(beacon))).not.toContain("SECRET");
    expect(sentBatches(beacon)[0]?.events[0]?.u).toBe("/book/manage");
  });

  it("records one pageview per client-side navigation", async () => {
    const { pageview, startAnalytics } = await freshCollector();
    startAnalytics();
    pageview(); // same path: ignored
    window.history.pushState(null, "", "/book");
    pageview();
    vi.advanceTimersByTime(10_000);
    const names = sentBatches(beacon).flatMap((batch) =>
      batch.events.map((event) => `${event.n} ${event.u}`),
    );
    expect(names.filter((name) => name.startsWith("pageview"))).toEqual([
      "pageview /",
      "pageview /book",
    ]);
  });

  it("stays silent with Global Privacy Control or ?cp_optout=1", async () => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
    let collector = await freshCollector();
    collector.startAnalytics();
    window.dispatchEvent(new Event("pagehide"));
    expect(beacon).not.toHaveBeenCalled();

    Object.defineProperty(navigator, "globalPrivacyControl", {
      value: undefined,
      configurable: true,
    });
    window.history.replaceState(null, "", "/?cp_optout=1");
    collector = await freshCollector();
    collector.startAnalytics();
    collector.track("faq_expanded", { index: 1 });
    window.dispatchEvent(new Event("pagehide"));
    expect(beacon).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("cp_optout")).toBe("1");
  });

  it("does not track admin pages", async () => {
    window.history.replaceState(null, "", "/admin/analytics");
    const { startAnalytics } = await freshCollector();
    startAnalytics();
    window.dispatchEvent(new Event("pagehide"));
    expect(beacon).not.toHaveBeenCalled();
  });

  it("does not track preview pages", async () => {
    window.history.replaceState(null, "", "/preview/home/00000000-0000-4000-8000-000000000001");
    const { startAnalytics } = await freshCollector();
    startAnalytics();
    window.dispatchEvent(new Event("pagehide"));
    expect(beacon).not.toHaveBeenCalled();
  });
});
