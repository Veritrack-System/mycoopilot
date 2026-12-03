import type { ComponentProps } from "react";

import { Badge } from "@/components/reui/badge";
import type { ContentRevisionMeta } from "@/functions/content";

type RevisionStatus = ContentRevisionMeta["status"];

const STATUS: Record<RevisionStatus, { variant: ComponentProps<typeof Badge>["variant"]; label: string }> = {
  draft: { variant: "info-light", label: "Draft" },
  pending_approval: { variant: "warning-light", label: "Waiting for approval" },
  approved: { variant: "primary-light", label: "Approved" },
  published: { variant: "success-light", label: "Live" },
  superseded: { variant: "outline", label: "Earlier version" },
  rejected: { variant: "outline", label: "Rejected" },
};

export function StatusBadge({ status }: { status: RevisionStatus }) {
  const item = STATUS[status];
  return <Badge variant={item.variant}>{item.label}</Badge>;
}
