import { getPaymentMethodConfig } from "@/lib/payment";
import type { CodPayoutForecast, CustomerOrder } from "@/server/types";

/**
 * Bi-weekly Friday Royal Express COD payout anchor date (YYYY-MM-DD in Asia/Colombo).
 * Example cycle: Fri Jan 1, 2027 -> Fri Jan 15, 2027 -> Fri Jan 29, 2027 (every 14 days).
 */
export const DEFAULT_COD_PAYOUT_ANCHOR_YMD = "2027-01-01";
export const COD_PAYOUT_CYCLE_DAYS = 14;

export function isCourierDeliveredStatus(
  curfoxLastStatus?: string | null
): boolean {
  const s = (curfoxLastStatus || "").trim();
  if (!s) return false;
  return /\bdelivered\b/i.test(s) && !/\bnot\s+delivered\b/i.test(s);
}

export function isPredictableCodPayoutOrder(
  order: Pick<
    CustomerOrder,
    | "paymentMethod"
    | "orderStatus"
    | "payoutCompleted"
    | "curfoxLastStatus"
    | "codValue"
  >
): boolean {
  return (
    getPaymentMethodConfig(order.paymentMethod).value === "cod" &&
    order.orderStatus === "ACTIVE" &&
    !order.payoutCompleted &&
    order.codValue > 0 &&
    isCourierDeliveredStatus(order.curfoxLastStatus)
  );
}

function getColomboYmd(now: Date = new Date()): string {
  try {
    // en-CA formats as YYYY-MM-DD
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

function ymdToDayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
}

function dayNumberToYmd(dayNum: number): string {
  const dt = new Date(dayNum * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function formatPayoutDateLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(dt);
}

export function getBiWeeklyFridayPayoutSchedule(
  now: Date = new Date(),
  anchorYmd: string = DEFAULT_COD_PAYOUT_ANCHOR_YMD
): {
  todayDate: string;
  upcomingPayoutDate: string;
  upcomingPayoutLabel: string;
  daysUntilUpcomingPayout: number;
  upcomingRelativeLabel: string;
  followingPayoutDate: string;
  followingPayoutLabel: string;
  cycleDays: number;
} {
  const cleanAnchor = /^\d{4}-\d{2}-\d{2}$/.test(anchorYmd.trim())
    ? anchorYmd.trim()
    : DEFAULT_COD_PAYOUT_ANCHOR_YMD;

  const todayDate = getColomboYmd(now);
  const todayDayNum = ymdToDayNumber(todayDate);
  const anchorDayNum = ymdToDayNumber(cleanAnchor);

  const diffDays = todayDayNum - anchorDayNum;
  const k = Math.ceil(diffDays / COD_PAYOUT_CYCLE_DAYS) || 0;

  const upcomingDayNum = anchorDayNum + k * COD_PAYOUT_CYCLE_DAYS;
  const followingDayNum = upcomingDayNum + COD_PAYOUT_CYCLE_DAYS;

  const daysUntilUpcomingPayout = Math.max(0, upcomingDayNum - todayDayNum);
  const upcomingPayoutDate = dayNumberToYmd(upcomingDayNum);
  const followingPayoutDate = dayNumberToYmd(followingDayNum);

  const upcomingRelativeLabel =
    daysUntilUpcomingPayout === 0
      ? "Today"
      : daysUntilUpcomingPayout === 1
        ? "Tomorrow"
        : `In ${daysUntilUpcomingPayout} days`;

  return {
    todayDate,
    upcomingPayoutDate,
    upcomingPayoutLabel: formatPayoutDateLabel(upcomingPayoutDate),
    daysUntilUpcomingPayout,
    upcomingRelativeLabel,
    followingPayoutDate,
    followingPayoutLabel: formatPayoutDateLabel(followingPayoutDate),
    cycleDays: COD_PAYOUT_CYCLE_DAYS,
  };
}

export function calculateCodPayoutForecast(
  allOrders: CustomerOrder[],
  now: Date = new Date(),
  anchorYmd?: string
): CodPayoutForecast {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const schedule = getBiWeeklyFridayPayoutSchedule(
    now,
    anchorYmd ||
      (typeof process !== "undefined"
        ? process.env.COD_PAYOUT_ANCHOR_DATE
        : undefined) ||
      DEFAULT_COD_PAYOUT_ANCHOR_YMD
  );

  let deliveredCount = 0;
  let predictableGrossCod = 0;
  let predictableCourierFees = 0;
  let predictableNetPayout = 0;
  let predictableNetProfit = 0;
  const deliveredOrderIds: number[] = [];

  let inTransitCount = 0;
  let inTransitGrossCod = 0;
  let inTransitNetPayout = 0;

  for (const o of allOrders) {
    if (getPaymentMethodConfig(o.paymentMethod).value !== "cod") continue;
    if (o.orderStatus !== "ACTIVE") continue;
    if (o.payoutCompleted) continue;

    const adv = Math.max(0, o.advancePayment || 0);
    const grossCod = Math.max(
      0,
      Number.isFinite(o.codValue)
        ? o.codValue
        : o.totalSellingPrice - o.discount + o.deliveryCharge - adv
    );
    if (grossCod <= 0) continue;
    const courierFee = Math.max(0, o.deliveryCharge || 0);
    const netBankRemittance = Math.max(0, grossCod - courierFee);

    if (isCourierDeliveredStatus(o.curfoxLastStatus)) {
      deliveredCount += 1;
      predictableGrossCod += grossCod;
      predictableCourierFees += courierFee;
      predictableNetPayout += netBankRemittance;
      predictableNetProfit += o.netProfit;
      deliveredOrderIds.push(o.id);
    } else {
      inTransitCount += 1;
      inTransitGrossCod += grossCod;
      inTransitNetPayout += netBankRemittance;
    }
  }

  return {
    ...schedule,
    deliveredOrdersCount: deliveredCount,
    deliveredOrderIds,
    predictableGrossCod: round2(predictableGrossCod),
    predictableCourierFees: round2(predictableCourierFees),
    predictableNetPayout: round2(predictableNetPayout),
    predictableNetProfit: round2(predictableNetProfit),
    inTransitOrdersCount: inTransitCount,
    inTransitGrossCod: round2(inTransitGrossCod),
    inTransitNetPayout: round2(inTransitNetPayout),
  };
}
