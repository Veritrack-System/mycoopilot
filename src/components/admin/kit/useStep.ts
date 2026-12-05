import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Runs one action at a time. While it runs, `busy` is true: disable the button with it,
 * so a double click can't send the same change twice. A thrown error becomes a toast.
 *
 *   const { busy, run } = useStep();
 *   <Button disabled={busy} onClick={() => run(async () => { ... })}>Save</Button>
 */
export function useStep(failMessage = "That didn't work. Try again.") {
  const [busy, setBusy] = useState(false);
  // A ref as well as state: two clicks in the same frame both see the old `busy` state.
  const running = useRef(false);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      try {
        await action();
      } catch {
        toast.error(failMessage);
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [failMessage],
  );

  return { busy, run };
}
