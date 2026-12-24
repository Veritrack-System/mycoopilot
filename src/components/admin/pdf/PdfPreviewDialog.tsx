import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { LoadError } from "@/components/admin/kit/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

/** What a report's builder hands back: the PDF and the sentences around it. */
export type BuiltPdf = {
  blob: Blob;
  /** Toast after Download, e.g. "Downloaded 12 bookings". */
  downloaded: string;
  /** Shown on phones, which can't preview a PDF inside the page. */
  phoneNote: string;
};

type State =
  { kind: "loading" } | { kind: "ready"; url: string; built: BuiltPdf } | { kind: "failed" };

/**
 * Builds a branded PDF each time it opens (so it always matches the screen), shows it, and
 * offers Download, Print or Cancel.
 */
export function PdfPreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  fileName,
  failedHint,
  build,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  fileName: string;
  failedHint: string;
  build: () => Promise<BuiltPdf>;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  // Read inside the effect without making every render a new build.
  const latest = useRef(build);
  latest.current = build;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let url: string | null = null;
    setState({ kind: "loading" });
    void (async () => {
      try {
        const built = await latest.current();
        if (cancelled) return;
        url = URL.createObjectURL(built.blob);
        setState({ kind: "ready", url, built });
      } catch (error) {
        console.error(error);
        if (!cancelled) setState({ kind: "failed" });
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, attempt]);

  function download() {
    if (state.kind !== "ready") return;
    const link = document.createElement("a");
    link.href = state.url;
    link.download = fileName;
    link.click();
    toast.success(state.built.downloaded);
  }

  function print() {
    if (state.kind !== "ready") return;
    const view = frame.current?.contentWindow;
    try {
      view?.focus();
      view?.print();
    } catch {
      // Some browsers won't print a PDF inside a frame: open it in a tab instead.
      window.open(state.url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {state.kind === "loading" ? (
          <div role="status" aria-label="Preparing the report" className="flex flex-col gap-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-[50svh]" />
          </div>
        ) : state.kind === "failed" ? (
          <LoadError
            title="The report didn't build."
            description={failedHint}
            onRetry={() => setAttempt((value) => value + 1)}
          />
        ) : (
          <>
            <iframe
              ref={frame}
              src={state.url}
              title={`${title} preview`}
              className="hidden h-[65svh] w-full rounded-md border border-border sm:block"
            />
            <p className="text-sm text-muted-foreground sm:hidden">{state.built.phoneNote}</p>
          </>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={state.kind !== "ready"}
            onClick={print}
            className="max-sm:hidden"
          >
            Print
          </Button>
          <Button type="button" disabled={state.kind !== "ready"} onClick={download}>
            Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
