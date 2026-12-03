import { formatDistanceToNow } from "date-fns";

import { Button } from "@/components/ui/button";
import type { SaveState } from "./useAutosave";

function savedText(at: string | null): string {
  if (!at) return "Saved";
  const date = new Date(at);
  // Date.now() is safe here: the editor renders only in the browser (see ContentEditor),
  // so there is no server HTML for this to disagree with.
  if (Date.now() - date.getTime() < 60_000) return "Saved just now";
  return `Saved ${formatDistanceToNow(date, { addSuffix: true })}`;
}

export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  let text = savedText("at" in state ? state.at : null);
  if (state.kind === "saving") text = "Saving…";
  else if (state.kind === "unsaved") text = "Unsaved changes";
  else if (state.kind === "error") text = "Couldn't save";
  // The conflict Alert below the header explains what happened.
  else if (state.kind === "conflict") text = "Not saved";

  return (
    <div className="flex items-center gap-1">
      <p className="text-xs whitespace-nowrap text-muted-foreground" role="status">
        {text}
      </p>
      {state.kind === "error" ? (
        <Button type="button" variant="ghost" size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
