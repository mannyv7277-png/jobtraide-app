import { Badge } from "@/components/ui/badge";

const TONE: Record<string, "default" | "success" | "warning" | "danger" | "brand" | "ai"> = {
  paid: "success",
  accepted: "success",
  completed: "success",
  done: "success",
  won: "success",
  in_progress: "brand",
  sent: "brand",
  viewed: "brand",
  scheduled: "brand",
  open: "default",
  draft: "default",
  in_review: "warning",
  partially_paid: "warning",
  on_hold: "warning",
  high: "warning",
  needs_you: "warning",
  overdue: "danger",
  declined: "danger",
  lost: "danger",
  urgent: "danger",
  void: "default",
  expired: "default",
  cancelled: "default",
};

/** Display text for a status key. Keys stay as stored (e.g. "cancelled"); the UI reads US English. */
export function statusText(status: string): string {
  return status === "cancelled" ? "canceled" : status.replace(/_/g, " ");
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge variant={TONE[status] ?? "default"}>{label ?? statusText(status)}</Badge>;
}
