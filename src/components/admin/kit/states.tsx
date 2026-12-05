import type { ReactNode } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

/**
 * The one error box for a data region that failed to load.
 * Every query-backed region uses this, so errors look and read the same everywhere.
 */
export function LoadError({
  title,
  description = "Check your connection and try again.",
  onRetry,
  retrying = false,
}: {
  /** What failed, in a few words: "Bookings didn't load". */
  title: string;
  description?: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
      <AlertAction>
        <Button type="button" size="sm" variant="outline" disabled={retrying} onClick={onRetry}>
          Retry
        </Button>
      </AlertAction>
    </Alert>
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
