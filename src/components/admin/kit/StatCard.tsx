import { Link, type LinkProps } from "@tanstack/react-router";

import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * One number with a label: "Calls this week · 4".
 *
 * - The label is small and grey; the number is large and bold, so the eye lands on it.
 * - `hint` is one short line under the number ("2 cancelled").
 * - `to` (+ `search`) makes the whole card a link to the list behind the number.
 *
 * Lay several out with `grid grid-cols-2 gap-3 lg:grid-cols-4`.
 */
export function StatCard({
  label,
  value,
  hint,
  to,
  search,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  to?: LinkProps["to"];
  search?: LinkProps["search"];
}) {
  const body = (
    <Card size="sm" className="h-full">
      <CardHeader className="gap-1">
        <CardDescription>{label}</CardDescription>
        <p className="text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </CardHeader>
    </Card>
  );
  if (!to) return body;
  return (
    <Link
      to={to}
      {...(search ? { search } : {})}
      className="rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&_[data-slot=card]]:transition-colors hover:[&_[data-slot=card]]:bg-muted/40"
    >
      {body}
    </Link>
  );
}

/** Placeholder in the same shape while the numbers load. */
export function StatCardSkeleton() {
  return (
    <Card size="sm" aria-hidden="true">
      <CardHeader className="gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-12" />
      </CardHeader>
    </Card>
  );
}
