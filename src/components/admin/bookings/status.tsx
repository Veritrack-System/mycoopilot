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

const INVITE = {
  accepted: { label: "Accepted", variant: "success-light" },
  tentative: { label: "Maybe", variant: "info-light" },
  declined: { label: "Declined", variant: "destructive-light" },
  needsAction: { label: "Not answered yet", variant: "outline" },
} as const;

export function InviteBadge({ response }: { response: string | null }) {
  const known = response ? INVITE[response as keyof typeof INVITE] : undefined;
  if (!known) return <span className="text-muted-foreground">Not read yet</span>;
  return <Badge variant={known.variant}>{known.label}</Badge>;
}
