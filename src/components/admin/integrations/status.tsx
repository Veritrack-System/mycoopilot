import { Badge } from "@/components/reui/badge";

const STATUS = {
  connected: ["success-light", "Connected"],
  reconnect: ["warning-light", "Reconnect required"],
  not_connected: ["secondary", "Not connected"],
  error: ["destructive-light", "Error"],
} as const;

export function IntegrationStatus({ status }: { status: keyof typeof STATUS }) {
  const [variant, label] = STATUS[status];
  return <Badge variant={variant}>{label}</Badge>;
}
