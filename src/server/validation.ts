import { z } from "zod";
import { PAYMENT_METHOD_VALUES } from "@/lib/payment";

export const orderItemSchema = z.object({
  bedsheetType: z.enum(["FLAT", "FITTED"]),
  bedSize: z.enum(["SINGLE", "DOUBLE", "QUEEN", "KING", "SUPER_KING"]),
  beddingDesign: z.string().min(1, "Bedding design is required"),
  quantity: z.coerce.number().int().min(1).default(1),
  pillowcaseQuantity: z.coerce.number().int().min(0).default(0),
  unitSellingPrice: z.coerce.number().min(0).optional(),
  unitProfit: z.coerce.number().min(0).optional(),
});

export const orderRequestSchema = z
  .object({
    orderNo: z.string().trim().max(100).optional().nullable(),
    waybillNo: z.string().trim().max(50).optional().default(""),
    customerName: z.string().min(1, "Customer name is required"),
    primaryPhone: z.string().min(5, "Primary phone is required"),
    secondaryPhone: z.string().optional().nullable(),
    address: z.string().min(1, "Address is required"),
    nearestCity: z.string().min(1, "Nearest city is required"),
    district: z.string().min(1, "District is required"),
    weight: z.coerce.number().min(0).optional().nullable(),
    createdAt: z.string().optional().nullable(),
    deliveryCharge: z.coerce.number().min(0).default(0),
    codValue: z.coerce.number().min(0).default(0),
    discount: z.coerce.number().min(0).default(0),
    paymentMethod: z.enum(PAYMENT_METHOD_VALUES).optional().default("cod"),
    orderStatus: z
      .enum(["ACTIVE", "RETURNED", "CANCELLED", "FAILED"])
      .optional()
      .default("ACTIVE"),
    pushToCurfox: z.boolean().optional().default(false),
    items: z
      .array(orderItemSchema)
      .min(1, "At least one bedsheet item is required"),
  })
  .refine((data) => !data.pushToCurfox || data.waybillNo.trim().length > 0, {
    message: "Royal Express Waybill ID is required when pushing to Curfox",
    path: ["waybillNo"],
  });
