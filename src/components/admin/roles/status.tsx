import { Badge } from "@/components/reui/badge";

export function RiskBadge({ risk }: { risk: "low" | "medium" | "high" }) {
  if (risk === "low") return null;
  if (risk === "medium") return <Badge variant="warning-light">Medium risk</Badge>;
  return <Badge variant="destructive-light">High risk</Badge>;
}
