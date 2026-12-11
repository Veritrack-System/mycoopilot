import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

function subscribeOnline(onStoreChange: () => void) {
  window.addEventListener("online", onStoreChange);
  window.addEventListener("offline", onStoreChange);
  return () => {
    window.removeEventListener("online", onStoreChange);
    window.removeEventListener("offline", onStoreChange);
  };
}

/** True only when the browser itself reports no network. The server render stays online. */
function useOffline() {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine === false, () => false);
}

/**
 * The one error for a data region that failed to load.
 * The sentence lives here. A caller passes title or description only when the failure is specific.
 * A missing connection replaces both with the offline sentence.
 */
export function LoadError({
  title = "This didn't load.",
  description = "The server didn't answer.",
  onRetry,
  retrying = false,
}: {
  title?: string;
  description?: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  const offline = useOffline();
  const heading = offline ? "You're offline." : title;
  const detail = offline ? "Reconnect, then try again." : description;
  return (
    <Empty role="alert" aria-busy={retrying} className="flex-none">
      <EmptyHeader>
        <EmptyTitle>{heading}</EmptyTitle>
        <EmptyDescription>{detail}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button type="button" className="w-full" disabled={retrying} onClick={onRetry}>
          {retrying ? "Trying again…" : "Try again"}
        </Button>
      </EmptyContent>
    </Empty>
  );
}

/**
 * The one empty state. Always give it exactly one action (a button or link) that moves the
 * person forward, such as "Invite member" or "Clear filters".
 */
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  );
}
