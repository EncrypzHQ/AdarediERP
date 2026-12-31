export type PaymentMethod =
  | "cod"
  | "bank_transfer"
  | "payhere"
  | "payable"
  | "koko"
  | "mintpay";

export interface PaymentMethodConfig {
  value: PaymentMethod;
  label: string;
  shortLabel: string;
  feeRate: number; // decimal e.g. 0.12 for 12%
  feePercentLabel: string;
  isPrepaid: boolean;
}

export const PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    value: "cod",
    label: "Cash on Delivery",
    shortLabel: "COD",
    feeRate: 0,
    feePercentLabel: "0%",
    isPrepaid: false,
  },
  {
    value: "bank_transfer",
    label: "Bank Transfer",
    shortLabel: "Bank Transfer",
    feeRate: 0,
    feePercentLabel: "0%",
    isPrepaid: true,
  },
  {
    value: "payhere",
    label: "PayHere (3.3% fee)",
    shortLabel: "PayHere",
    feeRate: 0.033,
    feePercentLabel: "3.3%",
    isPrepaid: true,
  },
  {
    value: "payable",
    label: "Payable (2.29% fee)",
    shortLabel: "Payable",
    feeRate: 0.0229,
    feePercentLabel: "2.29%",
    isPrepaid: true,
  },
  {
    value: "koko",
    label: "Koko (12% fee)",
    shortLabel: "Koko",
    feeRate: 0.12,
    feePercentLabel: "12%",
    isPrepaid: true,
  },
  {
    value: "mintpay",
    label: "Mintpay (10% fee)",
    shortLabel: "Mintpay",
    feeRate: 0.1,
    feePercentLabel: "10%",
    isPrepaid: true,
  },
];

export const PAYMENT_METHOD_VALUES = [
  "cod",
  "bank_transfer",
  "payhere",
  "payable",
  "koko",
  "mintpay",
] as const;

export function normalizePaymentMethod(raw: unknown): PaymentMethod {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (s === "koko") return "koko";
  if (s === "mintpay" || s === "mint_pay") return "mintpay";
  if (s === "payhere" || s === "pay_here") return "payhere";
  if (s === "payable" || s === "payments_lk" || s === "card") return "payable";
  if (s === "bank_transfer" || s === "bank" || s === "transfer") {
    return "bank_transfer";
  }
  return "cod";
}

export function getPaymentMethodConfig(
  method?: string | null
): PaymentMethodConfig {
  const normalized = normalizePaymentMethod(method);
  return (
    PAYMENT_METHODS.find((m) => m.value === normalized) ?? PAYMENT_METHODS[0]
  );
}

export function calculatePaymentGatewayFee(
  orderTotalAmount: number,
  method?: string | null
): number {
  const cfg = getPaymentMethodConfig(method);
  if (cfg.feeRate <= 0 || !Number.isFinite(orderTotalAmount) || orderTotalAmount <= 0) {
    return 0;
  }
  return Math.round(orderTotalAmount * cfg.feeRate * 100) / 100;
}
