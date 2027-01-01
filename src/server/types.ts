import type { PaymentMethod } from "@/lib/payment";

export type { PaymentMethod };
export type BedsheetType = "FLAT" | "FITTED";

export type FabricTier = "TWILL" | "FULL_COTTON";

export type BedSize = "SINGLE" | "DOUBLE" | "QUEEN" | "KING" | "SUPER_KING";

export type CurfoxSyncStatus = "NOT_SYNCED" | "SYNCED" | "FAILED";

export type ShippedSmsStatus = "SENT" | "FAILED";

export type OrderStatus = "ACTIVE" | "RETURNED" | "CANCELLED" | "FAILED";

export interface OrderItem {
  id: number;
  orderId: number;
  bedsheetType: BedsheetType;
  bedSize: BedSize;
  beddingDesign: string;
  quantity: number;
  pillowcaseQuantity: number;
  unitSellingPrice: number;
  unitProfit: number;
  lineSellingPrice: number;
  lineProfit: number;
}

export interface CustomerOrder {
  id: number;
  orderNo?: string | null;
  createdAt: string; // ISO string
  waybillNo: string; // Empty string "" when courier waybill is not assigned yet
  customerName: string;
  primaryPhone: string;
  secondaryPhone?: string | null;
  address: string;
  nearestCity: string;
  district: string;
  weight?: number | null;
  deliveryCharge: number;
  advancePayment: number;
  codValue: number;
  discount: number;
  paymentMethod: PaymentMethod;
  paymentGatewayFee: number;
  orderStatus: OrderStatus;
  payoutCompleted: boolean;
  shipped: boolean;
  shippedAt?: string | null;
  shippedSmsStatus?: ShippedSmsStatus | null;
  shippedSmsSentAt?: string | null;
  shippedSmsMessage?: string | null;
  totalSellingPrice: number;
  grossProfit: number;
  netProfit: number;
  curfoxSyncStatus: CurfoxSyncStatus;
  curfoxSyncMessage?: string | null;
  curfoxSyncedAt?: string | null;
  curfoxLastStatus?: string | null;
  items: OrderItem[];
}

export interface PricingRule {
  id: number;
  itemKey: string; // FLAT_SINGLE ... FITTED_SUPER_KING, FC_FLAT_SINGLE ... FC_FITTED_SUPER_KING, PILLOWCASE
  fabricTier?: FabricTier | null;
  bedsheetType?: BedsheetType | null;
  bedSize?: BedSize | null;
  itemLabel: string;
  sellingPrice: number;
  unitProfit: number;
  updatedAt?: string | null;
}

export interface CurfoxCity {
  id: string;
  name: string;
  stateName: string;
}

export interface CurfoxTrackingEvent {
  statusName: string;
  dateTime?: string | null;
  dateTimeAgo: string;
  userName: string;
}

export interface DailyMetric {
  date: string; // YYYY-MM-DD
  orders: number;
  revenue: number;
  netProfit: number;
  items: number;
}

export interface LabelMetric {
  label: string;
  orders: number;
  revenue: number;
  netProfit: number;
}

export interface ProductTypeMetric {
  type: string;
  quantity: number;
  revenue: number;
}

export interface DesignMetric {
  design: string;
  quantity: number;
  revenue: number;
  profit: number;
}

export interface RecentOrderRow {
  id: number;
  orderNo?: string | null;
  waybillNo: string;
  customerName: string;
  district: string;
  createdAt: string;
  totalSellingPrice: number;
  netProfit: number;
  itemCount: number;
  curfoxSyncStatus: CurfoxSyncStatus;
  curfoxLastStatus?: string | null;
}

export interface CodPayoutForecast {
  todayDate: string;
  upcomingPayoutDate: string;
  upcomingPayoutLabel: string;
  daysUntilUpcomingPayout: number;
  upcomingRelativeLabel: string;
  followingPayoutDate: string;
  followingPayoutLabel: string;
  cycleDays: number;
  deliveredOrdersCount: number;
  deliveredOrderIds: number[];
  predictableGrossCod: number;
  predictableCourierFees: number;
  predictableNetPayout: number;
  predictableNetProfit: number;
  inTransitOrdersCount: number;
  inTransitGrossCod: number;
  inTransitNetPayout: number;
}

export interface DashboardView {
  periodDays: number;
  totalOrders: number;
  totalItems: number;
  totalRevenue: number;
  grossProfit: number;
  netProfit: number;
  totalDiscount: number;
  totalDeliveryCharge: number;
  totalCod: number;
  avgOrderValue: number;
  avgNetProfit: number;
  unshippedOrdersCount: number;
  unshippedBedsheetQty: number;
  dailyTrend: DailyMetric[];
  currentMonthOrders: number;
  currentMonthItems: number;
  currentMonthRevenue: number;
  currentMonthGrossProfit: number;
  currentMonthNetProfit: number;
  currentMonthCodTotal: number;
  currentMonthAvgOrderValue: number;
  currentMonthAvgProfitPerOrder: number;
  currentMonthTopDistrict: string;
  currentMonthTopCity: string;
  currentMonthBestProductType: string;
  currentMonthTopBedSize: string;
  byDistrict: LabelMetric[];
  byCity: LabelMetric[];
  byBedsheetType: ProductTypeMetric[];
  byBedSize: LabelMetric[];
  byBeddingDesign: DesignMetric[];
  recentOrders: RecentOrderRow[];
  codPayoutForecast: CodPayoutForecast;
}

export interface AdarediStoreData {
  nextOrderId: number;
  nextItemId: number;
  orders: CustomerOrder[];
  pricingRules: PricingRule[];
}

export interface DesignCollection {
  id: number;
  slug: string;
  name: string;
  description?: string | null;
  designCount?: number;
  createdAt: string;
}

export interface CatalogDesign {
  id: number;
  designCode: string;
  name?: string | null;
  collectionId: number;
  collectionName: string;
  collectionSlug: string;
  imageUrl: string;
  createdAt: string;
}
