const htmlByRevision = new Map<string, { seq: number; html: string }>();
const pending = new Map<string, Promise<string>>();

function cacheKey(revisionId: string, seq: number) {
  return `${revisionId}:${seq}`;
}

/** The page already fetched for this save, if the editor has it. */
export function cachedPreview(revisionId: string, seq: number): string | undefined {
  const hit = htmlByRevision.get(revisionId);
  return hit?.seq === seq ? hit.html : undefined;
}

/**
 * Fetches the preview document and keeps the HTML (scripts removed) so the
 * sheet can paint it without a second navigation or the site's JavaScript.
 */
export function warmPreview(revisionId: string, seq: number): Promise<string> {
  const hit = cachedPreview(revisionId, seq);
  if (hit) return Promise.resolve(hit);
  const id = cacheKey(revisionId, seq);
  const inflight = pending.get(id);
  if (inflight) return inflight;

  const run = fetch(`/preview/home/${revisionId}`, { credentials: "same-origin" })
    .then(async (response) => {
      if (!response.ok) throw new Error("preview");
      const html = stripScripts(await response.text());
      htmlByRevision.set(revisionId, { seq, html });
      preloadStyles(html);
      return html;
    })
    .finally(() => pending.delete(id));

  pending.set(id, run);
  return run;
}

export function dropPreview(revisionId: string) {
  htmlByRevision.delete(revisionId);
}

function stripScripts(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/gi, "");
}

function preloadStyles(html: string) {
  if (typeof document === "undefined") return;
  for (const tag of html.matchAll(/<link\b[^>]*>/gi)) {
    const link = tag[0];
    if (!/rel="stylesheet"/.test(link)) continue;
    const href = /href="([^"]+)"/.exec(link)?.[1];
    if (!href || document.querySelector(`link[href="${href}"]`)) continue;
    const node = document.createElement("link");
    node.rel = "preload";
    node.as = "style";
    node.href = href;
    document.head.appendChild(node);
  }
}
