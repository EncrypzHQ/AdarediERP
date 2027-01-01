import { isCourierDeliveredStatus } from "@/lib/cod-payout";
import type { CurfoxSyncStatus } from "@/server/types";

export type BadgeTone =
  | "emerald"
  | "amber"
  | "rose"
  | "blue"
  | "slate"
  | "purple";

export function getCurfoxStatusInfo(input: {
  curfoxSyncStatus: CurfoxSyncStatus;
  curfoxLastStatus?: string | null;
  waybillNo?: string | null;
}): {
  label: string;
  tone: BadgeTone;
  isLiveCourierStatus: boolean;
} {
  const live = (input.curfoxLastStatus || "").trim();
  if (live) {
    const upper = live.toUpperCase();
    if (isCourierDeliveredStatus(live)) {
      return { label: live, tone: "emerald", isLiveCourierStatus: true };
    }
    if (
      upper.includes("RETURN") ||
      upper.includes("RTO") ||
      upper.includes("CANCEL")
    ) {
      return { label: live, tone: "rose", isLiveCourierStatus: true };
    }
    if (
      upper.includes("FAILED") ||
      upper.includes("RESCHEDULE") ||
      upper.includes("HOLD") ||
      upper.includes("ATTEMPT") ||
      upper.includes("ISSUE")
    ) {
      return { label: live, tone: "amber", isLiveCourierStatus: true };
    }
    if (
      upper.includes("RIDER") ||
      upper.includes("OUT FOR DELIVERY")
    ) {
      return { label: live, tone: "purple", isLiveCourierStatus: true };
    }
    return { label: live, tone: "blue", isLiveCourierStatus: true };
  }

  if (input.curfoxSyncStatus === "SYNCED") {
    return { label: "SYNCED", tone: "blue", isLiveCourierStatus: false };
  }
  if (input.curfoxSyncStatus === "FAILED") {
    return { label: "SYNC FAILED", tone: "rose", isLiveCourierStatus: false };
  }
  if (input.waybillNo && input.waybillNo.trim().length > 0) {
    return {
      label: "READY TO SYNC",
      tone: "amber",
      isLiveCourierStatus: false,
    };
  }
  return { label: "NOT SYNCED", tone: "slate", isLiveCourierStatus: false };
}

export function isRescheduledOrder(input: {
  orderStatus?: string | null;
  curfoxLastStatus?: string | null;
}): boolean {
  const status = (input.orderStatus || "ACTIVE").toUpperCase();
  if (status === "FAILED" || status === "RETURNED" || status === "CANCELLED") {
    return false;
  }
  const live = (input.curfoxLastStatus || "").toUpperCase();
  if (!live) return false;
  return (
    live.includes("RESCHEDULE") ||
    live.includes("HOLD") ||
    live.includes("ATTEMPT") ||
    live.includes("ISSUE")
  );
}

export function isFailedOrder(input: {
  orderStatus?: string | null;
  curfoxSyncStatus?: CurfoxSyncStatus;
  curfoxLastStatus?: string | null;
}): boolean {
  const status = (input.orderStatus || "ACTIVE").toUpperCase();
  if (status === "FAILED" || status === "RETURNED" || status === "CANCELLED") {
    return true;
  }
  const live = (input.curfoxLastStatus || "").toUpperCase();
  if (
    live.includes("FAILED") ||
    live.includes("RETURN") ||
    live.includes("RTO") ||
    live.includes("CANCEL")
  ) {
    return true;
  }
  return input.curfoxSyncStatus === "FAILED";
}
