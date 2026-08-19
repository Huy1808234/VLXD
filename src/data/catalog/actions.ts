"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUserRBAC, hasPermission } from "@/lib/rbac";
import { createClient } from "@/supabase-clients/server";

type Result = { success: true } | { success: false; error: string };

const optionalUuid = z.string().uuid().optional().or(z.literal(""));

const productSchema = z.object({
  name: z.string().trim().min(2, "Product name is required.").max(160),
  unit: z.string().trim().min(1, "Legacy unit label is required.").max(40),
  sku: z.string().trim().max(80).optional().or(z.literal("")),
  categoryId: optionalUuid,
  baseUomId: optionalUuid,
  purchaseUomId: optionalUuid,
  salesUomId: optionalUuid,
  trackBatch: z.coerce.boolean().optional(),
  retailPrice: z.coerce.number().min(0).optional().or(z.literal("")),
  wholesalePrice: z.coerce.number().min(0).optional().or(z.literal("")),
  minStockThreshold: z.coerce.number().min(0).optional().or(z.literal("")),
});

async function requireCatalogWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "PROCUREMENT", "WRITE") || hasPermission(rbac, "VAT", "WRITE") || hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "SALES", "WRITE")
    ? { success: true }
    : { success: false, error: "You do not have permission to create products." };
}

function clean(value: string | undefined) {
  return value?.trim() || null;
}

export async function createCatalogProduct(input: z.infer<typeof productSchema>): Promise<Result> {
  const authorization = await requireCatalogWrite();
  if (!authorization.success) return authorization;

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("products").insert({
    name: parsed.data.name,
    unit: parsed.data.unit,
    sku: clean(parsed.data.sku),
    category_id: clean(parsed.data.categoryId),
    base_uom_id: clean(parsed.data.baseUomId),
    purchase_uom_id: clean(parsed.data.purchaseUomId),
    sales_uom_id: clean(parsed.data.salesUomId),
    track_batch: Boolean(parsed.data.trackBatch),
    retail_price: typeof parsed.data.retailPrice === "number" ? parsed.data.retailPrice : 0,
    wholesale_price: typeof parsed.data.wholesalePrice === "number" ? parsed.data.wholesalePrice : 0,
    min_stock_threshold: typeof parsed.data.minStockThreshold === "number" ? parsed.data.minStockThreshold : 0,
    stock_quantity: 0,
    is_active: true,
  });

  if (error) return { success: false, error: error.message };
  revalidatePath("/ban-hang");
  revalidatePath("/mua-hang");
  revalidatePath("/hoa-don-thue");
  revalidatePath("/cong-no-khach-hang");
  return { success: true };
}
