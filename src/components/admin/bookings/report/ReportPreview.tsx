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
import { exportBookingsReport } from "@/functions/bookings";
import type { BookingStatus } from "../status";
import type { ReportScope } from "./types";

type ReportInput = { q?: string; status?: BookingStatus[]; from?: string; to?: string };

type State =
  | { kind: "loading" }
  | { kind: "ready"; url: string; count: number; truncated: boolean }
  | { kind: "failed" };

/**
 * Builds the branded PDF, shows it, and offers Download, Print or Cancel. The report is
 * generated each time the dialog opens, so it always matches the current filters.
 */
export function ReportPreview({
  open,
  onOpenChange,
  input,
  scope,
  fileName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  input: ReportInput;
  scope: ReportScope;
  fileName: string;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  // Read inside the effect without making every render a new request.
  const latest = useRef({ input, scope });
  latest.current = { input, scope };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let url: string | null = null;
    setState({ kind: "loading" });
    void (async () => {
      try {
        const [data, { renderReport }] = await Promise.all([
          exportBookingsReport({ data: latest.current.input }),
          import("./render"),
        ]);
        const blob = await renderReport(data, latest.current.scope);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setState({ kind: "ready", url, count: data.rows.length, truncated: data.truncated });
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
    toast.success(
      state.truncated ? `Downloaded the first ${state.count} bookings` : `Downloaded ${state.count} bookings`,
    );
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
          <DialogTitle>Bookings report</DialogTitle>
          <DialogDescription>
            {scope.range}
            {scope.filters.length > 0 ? ` · ${scope.filters.join(" · ")}` : ""}
          </DialogDescription>
        </DialogHeader>

        {state.kind === "loading" ? (
          <div role="status" aria-label="Preparing the report" className="flex flex-col gap-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-[50svh]" />
          </div>
        ) : state.kind === "failed" ? (
          <LoadError
            title="The report didn't build."
            description="Try again. If it keeps failing, export a CSV instead."
            onRetry={() => setAttempt((value) => value + 1)}
          />
        ) : (
          <>
            <iframe
              ref={frame}
              src={state.url}
              title="Bookings report preview"
              className="hidden h-[65svh] w-full rounded-md border border-border sm:block"
            />
            <p className="text-sm text-muted-foreground sm:hidden">
              Your report with {state.count} bookings is ready. Phones can't preview a PDF here, so download it to view.
            </p>
          </>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant="outline" disabled={state.kind !== "ready"} onClick={print} className="max-sm:hidden">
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
