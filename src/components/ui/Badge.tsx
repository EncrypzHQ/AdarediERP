import React from "react";

type Tone = "emerald" | "amber" | "rose" | "blue" | "slate" | "purple";

const TONE_MAP: Record<Tone, string> = {
  emerald:
    "bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70",
  amber:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
  rose:
    "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
  blue:
    "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70",
  purple:
    "bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70",
  slate:
    "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700",
};

export function Badge({
  children,
  tone = "slate",
}: {
  children: React.ReactNode;
  tone?: Tone;
}) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${TONE_MAP[tone]}`}
    >
      {children}
    </span>
  );
}

export function statusTone(status: string): Tone {
  switch (status) {
    case "completed":
    case "delivered":
    case "received":
    case "paid":
    case "posted":
    case "active":
      return "emerald";
    case "stitching":
    case "qc":
    case "in_production":
    case "shipped":
    case "dispatched":
    case "ordered":
    case "confirmed":
      return "blue";
    case "cutting":
    case "packing":
    case "packed":
    case "partial":
    case "pending":
    case "on_leave":
      return "amber";
    case "cancelled":
    case "failed":
    case "unpaid":
    case "inactive":
      return "rose";
    default:
      return "slate";
  }
}
