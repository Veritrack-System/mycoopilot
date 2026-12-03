import type { BrowserEventName, BrowserEvents, CtaPlacement, Section } from "./events";

/**
 * First-party, cookieless collector (architecture review §13.2). No cookies, no localStorage,
 * no fingerprinting in the browser: the server derives a daily visitor hash from the request.
 * Honours Global Privacy Control, Do Not Track and `?cp_optout=1` (for this browser session).
 */

const ENDPOINT = "/api/collect";
const PROPERTY = "cp_web";
const BATCH = 10;
const FLUSH_MS = 10_000;
const IDLE_MS = 30_000;
const SECTION_DWELL_MS = 1_000;
const MAX_SLICE_MS = 1_800_000;
const UNTRACKED = /^\/(admin|connect|api|preview)(\/|$)/;

/** Section ids on the homepage → catalogue names. */
const SECTION_IDS: Record<string, Section> = {
  hero: "hero",
  problem: "problem",
  "what-we-fix": "outcomes",
  "ways-to-work": "ways-to-work",
  proof: "proof",
  founder: "founder",
  faq: "faq",
  book: "final-cta",
};

type Wire = {
  id: string;
  n: BrowserEventName;
  t: number;
  u: string;
  r?: string;
  utm?: Record<string, string>;
  props?: Record<string, string | number>;
};

const queue: Wire[] = [];
/** Events recorded before the collector starts (it starts when the browser is idle). */
const early: Wire[] = [];
let started = false;
let firstPageview = true;
let currentPath = "";
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let activeMs = 0;
let lastInput = 0;
let lastTick = 0;
let depth = 0;
let sentDepth = 0;
let observer: IntersectionObserver | undefined;
let listeners: AbortController | undefined;
let ticker: ReturnType<typeof setInterval> | undefined;
const seenSections = new Set<Section>();
const dwellTimers = new Map<Element, ReturnType<typeof setTimeout>>();

function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.globalPrivacyControl === true || nav.doNotTrack === "1") return true;
  try {
    return sessionStorage.getItem("cp_optout") === "1";
  } catch {
    return false;
  }
}

function pathOf(pathname: string): string {
  // Manage links carry a private token; it never leaves the browser.
  return pathname.startsWith("/book/manage") ? "/book/manage" : pathname;
}

function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function push(event: Omit<Wire, "id" | "t" | "u">): void {
  if (typeof window === "undefined" || UNTRACKED.test(location.pathname)) return;
  const wire = { id: uuid(), t: Date.now(), u: pathOf(location.pathname), ...event };
  if (!started) {
    if (early.length < BATCH) early.push(wire);
    return;
  }
  queue.push(wire);
  if (queue.length >= BATCH) flush();
  else flushTimer ??= setTimeout(flush, FLUSH_MS);
}

function flush(): void {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  while (queue.length > 0) {
    const body = JSON.stringify({ v: 1, p: PROPERTY, events: queue.splice(0, 20) });
    // text/plain keeps sendBeacon a "simple" request.
    const sent = navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "text/plain" }));
    if (!sent) {
      void fetch(ENDPOINT, {
        method: "POST",
        body,
        keepalive: true,
        headers: { "content-type": "text/plain" },
      }).catch(() => {});
    }
  }
}

/** Records a catalogue event. Calls made before the collector starts are held and sent after the first pageview. */
export function track<Name extends BrowserEventName>(
  name: Name,
  ...props: BrowserEvents[Name] extends null ? [] : [BrowserEvents[Name]]
): void {
  push({ n: name, ...(props[0] ? { props: props[0] as Record<string, string | number> } : {}) });
}

/* ── Engagement: visible + interacted with in the last 30 s ─────────────── */

function measureDepth(): void {
  const doc = document.documentElement;
  const scrollable = Math.max(doc.scrollHeight, 1);
  depth = Math.max(
    depth,
    Math.min(100, Math.round(((window.scrollY + window.innerHeight) / scrollable) * 100)),
  );
}

function onInput(): void {
  lastInput = Date.now();
}

function tick(): void {
  const now = Date.now();
  if (document.visibilityState === "visible" && now - lastInput < IDLE_MS)
    activeMs += now - lastTick;
  lastTick = now;
}

function sendEngagement(): void {
  tick();
  if (activeMs < 1000 && depth <= sentDepth) return;
  track("engagement", { ms: Math.min(Math.round(activeMs), MAX_SLICE_MS), depth });
  activeMs = 0;
  sentDepth = depth;
}

/* ── Sections: ≥ 50 % of it (or of the screen) visible for ≥ 1 s ─────────── */

function observeSections(): void {
  observer?.disconnect();
  dwellTimers.forEach(clearTimeout);
  dwellTimers.clear();
  seenSections.clear();
  if (location.pathname !== "/" || typeof IntersectionObserver === "undefined") return;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const section = SECTION_IDS[entry.target.id];
        if (!section || seenSections.has(section)) continue;
        const fillsScreen = entry.intersectionRect.height >= window.innerHeight * 0.5;
        if (entry.isIntersecting && (entry.intersectionRatio >= 0.5 || fillsScreen)) {
          if (dwellTimers.has(entry.target)) continue;
          dwellTimers.set(
            entry.target,
            setTimeout(() => {
              seenSections.add(section);
              track("section_viewed", { section });
            }, SECTION_DWELL_MS),
          );
        } else {
          clearTimeout(dwellTimers.get(entry.target));
          dwellTimers.delete(entry.target);
        }
      }
    },
    { threshold: [0, 0.25, 0.5, 0.75, 1] },
  );
  for (const id of Object.keys(SECTION_IDS)) {
    const element = document.getElementById(id);
    if (element) observer.observe(element);
  }
}

/* ── Clicks: booking CTAs and outbound links ─────────────────────────────── */

function onClick(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  const cta = target?.closest<HTMLElement>("[data-cta]");
  if (cta) {
    track("discovery_call_clicked", { placement: (cta.dataset["cta"] as CtaPlacement) || "other" });
    return;
  }
  const link = target?.closest<HTMLAnchorElement>("a[href]");
  if (link && /^https?:$/.test(link.protocol) && link.host !== location.host) {
    track("outbound_clicked", { host: link.hostname.replace(/^www\./, "").slice(0, 100) });
  }
}

/* ── Pageviews ──────────────────────────────────────────────────────────── */

/** Call on every client-side navigation. Repeat calls for the same path are ignored. */
export function pageview(): void {
  if (!started || location.pathname === currentPath) return;
  if (currentPath) sendEngagement();
  currentPath = location.pathname;
  depth = 0;
  sentDepth = 0;
  activeMs = 0;
  lastTick = Date.now();
  lastInput = lastTick;

  const event: Omit<Wire, "id" | "t" | "u"> = { n: "pageview" };
  if (firstPageview && document.referrer) event.r = document.referrer;
  const params = new URLSearchParams(location.search);
  const utm: Record<string, string> = {};
  for (const key of ["source", "medium", "campaign", "term", "content"]) {
    const value = params.get(`utm_${key}`);
    if (value) utm[key] = value.slice(0, 100);
  }
  if (Object.keys(utm).length > 0) event.utm = utm;
  firstPageview = false;
  push(event);
  measureDepth();
  // Let the new route render before looking for its sections.
  requestAnimationFrame(observeSections);
}

/** Starts the collector once per page load. Call after hydration, when the browser is idle. */
export function startAnalytics(): void {
  if (started || typeof window === "undefined") return;
  const flag = new URLSearchParams(location.search).get("cp_optout");
  try {
    if (flag === "1") sessionStorage.setItem("cp_optout", "1");
    if (flag === "0") sessionStorage.removeItem("cp_optout");
  } catch {
    // Storage blocked: GPC/DNT still apply.
  }
  if (optedOut()) {
    early.length = 0;
    return;
  }
  started = true;

  listeners = new AbortController();
  const { signal } = listeners;
  const passive = { passive: true, capture: true, signal } as const;
  for (const type of ["pointerdown", "keydown", "touchstart", "wheel"])
    addEventListener(type, onInput, passive);
  addEventListener(
    "scroll",
    () => {
      onInput();
      measureDepth();
    },
    passive,
  );
  addEventListener("click", onClick, { capture: true, signal });
  ticker = setInterval(tick, 1000);
  const leave = () => {
    sendEngagement();
    flush();
  };
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") leave();
      else lastTick = Date.now();
    },
    { signal },
  );
  addEventListener("pagehide", leave, { signal });
  pageview();
  queue.push(...early.splice(0));
}

/** Removes every listener and timer (hot reload and tests). Queued events are dropped. */
export function stopAnalytics(): void {
  listeners?.abort();
  clearInterval(ticker);
  clearTimeout(flushTimer);
  observer?.disconnect();
  dwellTimers.forEach(clearTimeout);
  dwellTimers.clear();
  queue.length = 0;
  early.length = 0;
  started = false;
  currentPath = "";
  firstPageview = true;
}
