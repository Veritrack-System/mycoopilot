import { Link } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

/** ReUI c-button-50: a link whose chevron slides left on hover. */
export function BackLink({
  to,
  label = "Go back",
  compact = false,
}: {
  to: "/admin/overview" | "/admin/bookings" | "/admin/roles" | "/admin/contacts";
  label?: string;
  compact?: boolean;
}) {
  const icon = (
    <ChevronLeftIcon
      data-icon="inline-start"
      aria-hidden="true"
      className="transition-transform duration-200 group-hover/back-button:-translate-x-1 motion-reduce:transition-none"
    />
  );
  if (to === "/admin/bookings") {
    return (
      <Button variant="link" size="sm" className="group/back-button" asChild>
        <Link to="/admin/bookings" search={{ page: 1, sort: "start_asc" }}>
          {icon}
          {compact ? <span className="max-sm:sr-only">{label}</span> : label}
        </Link>
      </Button>
    );
  }
  if (to === "/admin/roles" || to === "/admin/contacts") {
    return (
      <Button variant="link" size="sm" className="group/back-button" asChild>
        <Link to={to}>
          {icon}
          {compact ? <span className="max-sm:sr-only">{label}</span> : label}
        </Link>
      </Button>
    );
  }
  return (
    <Button variant="link" size="sm" className="group/back-button" asChild>
      <Link to="/admin/overview">
        {icon}
        {compact ? <span className="max-sm:sr-only">{label}</span> : label}
      </Link>
    </Button>
  );
}
