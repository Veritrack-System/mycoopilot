import { Badge } from "@/components/reui/badge";

const STATUS = {
  confirmed: { label: "Confirmed", variant: "success-light" },
  pending_sync: { label: "Syncing", variant: "info-light" },
  reschedule_sync: { label: "Syncing", variant: "info-light" },
  needs_review: { label: "Needs review", variant: "warning-light" },
  failed: { label: "Failed", variant: "destructive-light" },
  cancelled: { label: "Cancelled", variant: "secondary" },
  completed: { label: "Completed", variant: "outline" },
  no_show: { label: "No-show", variant: "warning-light" },
} as const;

export type BookingStatus = keyof typeof STATUS;

export function StatusBadge({ status }: { status: string }) {
  const known = STATUS[status as BookingStatus];
  if (!known) return <Badge variant="outline">{status}</Badge>;
  return <Badge variant={known.variant}>{known.label}</Badge>;
}

export const STATUS_OPTIONS = (Object.keys(STATUS) as BookingStatus[]).map((status) => ({
  value: status,
  label: STATUS[status].label,
}));
