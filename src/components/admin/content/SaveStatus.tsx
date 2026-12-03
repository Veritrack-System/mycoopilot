import { formatDistanceToNow } from "date-fns";

import { Button } from "@/components/ui/button";
import type { SaveState } from "./useAutosave";

export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  let text = "Saved";
  if (state.kind === "saving") text = "Saving…";
  else if (state.kind === "unsaved") text = "Unsaved changes";
  else if (state.kind === "error") text = "Couldn't save — retrying when you type";
  else if (state.kind === "saved" && state.at) {
    text = `Saved ${formatDistanceToNow(new Date(state.at), { addSuffix: true })}`;
  } else if (state.kind === "conflict") text = state.message;

  return (
    <p className="text-xs text-muted-foreground" role="status">
      {text}
      {state.kind === "error" ? (
        <>
          {" "}
          <Button type="button" variant="ghost" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </>
      ) : null}
    </p>
  );
}
