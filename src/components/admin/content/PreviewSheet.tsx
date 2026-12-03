import { ExternalLinkIcon, RotateCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const DEVICE_WIDTH = { phone: 390, desktop: 1440 } as const;
type Device = keyof typeof DEVICE_WIDTH;

/**
 * Opens the draft as the site renders it. The sheet opens at once, waits for pending
 * edits to save, then loads the page, so the preview always shows the latest save.
 */
export function PreviewButton({
  revisionId,
  savedSeq,
  onOpen,
}: {
  revisionId: string;
  /** Changes after every stored save; the frame reloads when it does. */
  savedSeq: number;
  /** Saves pending edits. Resolves once they are stored. */
  onOpen: () => Promise<void>;
}) {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<Device>("phone");
  const [saving, setSaving] = useState(false);
  const [reloads, setReloads] = useState(0);
  const src = `/preview/home/${revisionId}`;
  // A phone has no room for a 1440px page, so it always shows its own width.
  const shown: Device = isMobile ? "phone" : device;

  async function saveThen(next: () => void) {
    setSaving(true);
    try {
      await onOpen();
    } finally {
      setSaving(false);
      next();
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setOpen(true);
          void saveThen(() => setReloads((count) => count + 1));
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => void saveThen(() => setReloads((count) => count + 1))}
                >
                  <RotateCwIcon aria-hidden="true" />
                  Refresh
                </Button>
                <Button type="button" variant="ghost" size="sm" asChild>
                  <a href={src} target="_blank" rel="noopener noreferrer">
                    <ExternalLinkIcon aria-hidden="true" />
                    New tab
                  </a>
                </Button>
              </div>
            </div>
            <PreviewFrame
              key={`${savedSeq}:${reloads}`}
              src={saving ? null : src}
              designWidth={isMobile ? null : DEVICE_WIDTH[shown]}
            />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * Renders the page at `designWidth` and shrinks it to fit the space, the way a browser
 * window of that width would look. `null` uses the space's own width.
 */
function PreviewFrame({ src, designWidth }: { src: string | null; designWidth: number | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = designWidth ?? size.width;
  const scale = width > 0 ? Math.min(1, size.width / width) : 0;
  const ready = src !== null && scale > 0;

  // The page is readable once its HTML and styles are in, which is before the browser's
  // "load" event (that waits for every script). Drop the placeholder at that point.
  useEffect(() => {
    if (!ready || loaded) return;
    const timer = setInterval(() => {
      const page = frame.current?.contentDocument;
      if (page && page.readyState !== "loading" && page.querySelector("h1")) setLoaded(true);
    }, 150);
    return () => clearInterval(timer);
  }, [ready, loaded]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1">
      <div
        ref={box}
        className={cn(
          "relative min-h-0 w-full flex-1 overflow-hidden border bg-background",
          // 392px = 390px of page plus the 1px border on each side.
          designWidth === DEVICE_WIDTH.phone && "mx-auto max-w-[392px]",
        )}
      >
        {ready ? (
          <iframe
            ref={frame}
            title="Homepage preview"
            src={src}
            onLoad={() => setLoaded(true)}
            className="absolute top-0 left-0 origin-top-left border-0"
            style={{ width, height: size.height / scale, transform: `scale(${scale})` }}
          />
        ) : null}
        {loaded ? null : (
          <div className="absolute inset-0 flex flex-col gap-3 bg-background p-4" aria-hidden="true">
            <Skeleton className="h-8 w-1/3" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        )}
      </div>
      {designWidth && scale > 0 && scale < 1 ? (
        <p className="text-center text-xs text-muted-foreground">
          {designWidth}px wide, shown at {Math.round(scale * 100)}%
        </p>
      ) : null}
    </div>
  );
}
