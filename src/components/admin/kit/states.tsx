import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

/**
 * The one error for a data region that failed to load.
 * Every query-backed region uses this, so the message and the retry read the same everywhere.
 */
export function LoadError({
  title,
  description = "Try again in a moment.",
  onRetry,
  retrying = false,
}: {
  /** One sentence for what failed: "We couldn't load bookings." */
  title: string;
  description?: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <Empty role="alert" aria-busy={retrying} className="flex-none">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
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
