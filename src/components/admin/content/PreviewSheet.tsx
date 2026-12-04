import { ExternalLinkIcon, RotateCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { cachedPreview, dropPreview, warmPreview } from "./preview-cache";

const DEVICE_WIDTH = { phone: 390, desktop: 1440 } as const;
type Device = keyof typeof DEVICE_WIDTH;

/**
 * Opens the draft as the site renders it. The page is fetched while the editor
 * is open, so Preview shows that copy at once. A newer save replaces it in place.
 */
export function PreviewButton({
  revisionId,
  savedSeq,
  onOpen,
}: {
  revisionId: string;
  /** Changes after every stored save; the frame swaps to that copy when it arrives. */
  savedSeq: number;
  /** Saves pending edits. Resolves once they are stored. */
  onOpen: () => Promise<void>;
}) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<Device>("phone");
  const [html, setHtml] = useState<string | null>(() => cachedPreview(revisionId, savedSeq) ?? null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const src = `/preview/home/${revisionId}`;
  const shown: Device = isMobile ? "phone" : device;

  useEffect(() => {
    const hit = cachedPreview(revisionId, savedSeq);
    if (hit) {
      setHtml(hit);
      setFailed(false);
      return;
    }
    let cancel = false;
    void warmPreview(revisionId, savedSeq)
      .then((next) => {
        if (cancel) return;
        setHtml(next);
        setFailed(false);
      })
      .catch(() => {
        if (!cancel) setFailed(true);
      });
    return () => {
      cancel = true;
    };
  }, [revisionId, savedSeq]);

  function refresh() {
    setRefreshing(true);
    dropPreview(revisionId);
    void onOpen()
      .then(() => warmPreview(revisionId, savedSeq))
      .then((next) => {
        setHtml(next);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setRefreshing(false));
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setOpen(true);
          void onOpen();
        }}
      >
        Preview
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className={cn(
            "data-[side=right]:w-full",
            shown === "desktop"
              ? "data-[side=right]:sm:max-w-none data-[side=right]:lg:w-[min(calc(100vw-4rem),90rem)]"
              : "data-[side=right]:sm:max-w-md",
          )}
        >
          <SheetHeader>
            <SheetTitle>Preview</SheetTitle>
            <SheetDescription>This is how visitors will see your page once it goes live.</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              {isMobile ? null : (
                <ToggleGroup
                  type="single"
                  size="sm"
                  variant="outline"
                  value={device}
                  onValueChange={(value) => {
                    if (value === "phone" || value === "desktop") setDevice(value);
                  }}
                  aria-label="Preview width"
                >
                  <ToggleGroupItem value="phone">Phone</ToggleGroupItem>
                  <ToggleGroupItem value="desktop">Desktop</ToggleGroupItem>
                </ToggleGroup>
              )}
              <div className="ml-auto flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" disabled={refreshing} onClick={refresh}>
                  <RotateCwIcon aria-hidden="true" />
                  Refresh
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void onOpen().then(() => window.open(src, "_blank", "noopener,noreferrer"));
                  }}
                >
                  <ExternalLinkIcon aria-hidden="true" />
                  New tab
                </Button>
              </div>
            </div>
            {failed && !html ? (
              <Alert variant="destructive">
                <AlertTitle>Preview didn't load</AlertTitle>
                <AlertDescription>Check your connection and try again.</AlertDescription>
                <Button type="button" size="sm" variant="outline" onClick={refresh}>
                  Retry
                </Button>
              </Alert>
            ) : (
              <PreviewFrame html={html} designWidth={isMobile ? null : DEVICE_WIDTH[shown]} />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * Renders the stored page at `designWidth` and shrinks it to fit.
 * `null` uses the space's own width. Phone and desktop share one frame.
 */
function PreviewFrame({ html, designWidth }: { html: string | null; designWidth: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!html) return;
    let frameId = 0;
    let frames = 0;
    const tick = () => {
      frames += 1;
      const page = frame.current?.contentDocument;
      if (page && page.readyState !== "loading" && page.querySelector("h1")) {
        setPainted(true);
        return;
      }
      if (frames > 30) return;
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [html]);

  const width = designWidth ?? (size.width || 390);
  const scale = size.width > 0 ? Math.min(1, size.width / width) : 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <div
        ref={box}
        className={cn(
          "relative min-h-0 w-full flex-1 overflow-hidden border bg-background",
          designWidth === DEVICE_WIDTH.phone && "mx-auto max-w-[392px]",
        )}
      >
        {html ? (
          <iframe
            ref={frame}
            title="Homepage preview"
            srcDoc={html}
            sandbox="allow-same-origin"
            onLoad={() => setPainted(true)}
            className="absolute top-0 left-0 origin-top-left border-0"
            style={{ width, height: size.height > 0 ? size.height / scale : 800, transform: `scale(${scale})` }}
          />
        ) : null}
        {painted ? null : (
          <div className="absolute inset-0 flex flex-col gap-3 bg-background p-4" aria-hidden="true">
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        )}
      </div>
      {designWidth && scale < 1 ? (
        <p className="text-center text-xs text-muted-foreground">
          {designWidth}px wide, shown at {Math.round(scale * 100)}%
        </p>
      ) : null}
    </div>
  );
}
