"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUserRBAC, hasPermission } from "@/lib/rbac";
import { createClient } from "@/supabase-clients/server";

type Result = { success: true } | { success: false; error: string };
type Relation<T> = T | T[] | null | undefined;

const uuid = z.string().uuid("Dữ liệu tham chiếu không hợp lệ.");
const optionalUuid = z.string().uuid().optional().or(z.literal(""));
const optionalText = z.string().trim().max(500).optional().or(z.literal(""));
const money = z.coerce.number().min(0, "Số tiền không hợp lệ.");
const quantity = z.coerce.number().positive("Số lượng phải lớn hơn 0.");

const vatInvoiceItemSchema = z.object({
  productId: optionalUuid,
  rawDescription: z.string().trim().min(2, "Tên hàng hóa/dịch vụ là bắt buộc.").max(240),
  quantity,
  uomId: optionalText,
  unitPrice: money,
  vatRate: z.coerce.number().min(0).max(20).default(10),
});

const vatInvoiceSchema = z.object({
  invoiceType: z.enum(["INPUT", "OUTPUT"]),
  supplierId: optionalUuid,
  customerId: optionalUuid,
  invoiceNo: z.string().trim().min(1, "Số hóa đơn là bắt buộc.").max(80),
  symbol: z.string().trim().min(1, "Ký hiệu hóa đơn là bắt buộc.").max(40),
  issueDate: z.string().trim().min(1, "Ngày hóa đơn là bắt buộc."),
  sellerTaxCode: optionalText,
  buyerTaxCode: optionalText,
  xmlFileUrl: optionalText,
  xmlHash: optionalText,
  note: optionalText,
  items: z.array(vatInvoiceItemSchema).min(1, "Hóa đơn phải có ít nhất một dòng."),
});

const verificationSchema = z.object({
  vatInvoiceId: uuid,
  verificationSource: z.string().trim().min(2).max(80).default("MANUAL"),
  invoiceFound: z.coerce.boolean(),
  taxCodeMatched: z.coerce.boolean(),
  amountMatched: z.coerce.boolean(),
  sellerTaxStatus: z.enum(["UNKNOWN", "ACTIVE", "INACTIVE", "RISKY"]),
  sellerRiskStatus: z.enum(["UNKNOWN", "LOW", "MEDIUM", "HIGH", "BLOCKED"]),
  result: z.enum(["PASS", "WARNING", "FAIL"]),
  note: optionalText,
});

const documentMatchSchema = z.object({
  vatInvoiceId: uuid,
  vatInvoiceItemId: optionalUuid,
  purchaseOrderItemId: optionalUuid,
  goodsReceiptItemId: optionalUuid,
  purchaseInvoiceId: optionalUuid,
  paymentId: optionalUuid,
  matchedQuantity: z.coerce.number().min(0).optional().or(z.literal("")),
  matchedAmount: z.coerce.number().min(0).optional().or(z.literal("")),
  matchStatus: z.enum(["PENDING", "MATCHED", "PARTIAL", "MISMATCH", "REJECTED"]),
  note: optionalText,
});

const supplierTaxProfileSchema = z.object({
  supplierId: uuid,
  taxCode: optionalText,
  riskStatus: z.enum(["UNKNOWN", "LOW", "MEDIUM", "HIGH", "BLOCKED"]),
  source: optionalText,
  note: optionalText,
});

const taxRuleSchema = z.object({
  code: z.string().trim().min(2).max(80),
  version: z.coerce.number().int().positive().default(1),
  name: z.string().trim().min(2).max(160),
  description: optionalText,
  severity: z.enum(["INFO", "WARNING", "HIGH", "CRITICAL"]),
  thresholdAmount: z.coerce.number().min(0).optional().or(z.literal("")),
  thresholdDays: z.coerce.number().int().min(0).optional().or(z.literal("")),
  effectiveFrom: z.string().trim().min(1),
  effectiveTo: optionalText,
  isActive: z.coerce.boolean().default(true),
});

function clean(value: string | undefined) {
  return value?.trim() || null;
}

function cleanUuid(value: string | undefined) {
  return value?.trim() || null;
}

function normalizeRelation<T>(relation: Relation<T>): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation ?? null;
}

function refresh() {
  revalidatePath("/hoa-don-thue");
}

async function requireVatRead(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "VAT", "READ") || hasPermission(rbac, "ACCOUNTING", "READ")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền xem phân hệ kiểm soát hóa đơn VAT." };
}

async function requireVatWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "VAT", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền ghi dữ liệu kiểm soát hóa đơn VAT." };
}

async function requireVatApprove(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "VAT", "APPROVE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền cấu hình/chốt soát xét VAT." };
}

function isSchemaError(message: string) {
  return message.includes("schema cache") || message.includes("Could not find the table") || message.includes("does not exist");
}

export type VatProduct = { id: string; name: string; unit: string };
export type VatSupplier = { id: string; name: string; tax_code: string | null; debt_balance: number };
export type VatCustomer = { id: string; full_name: string; phone: string | null };

export type VatInvoiceItemRow = {
  id: string;
  vat_invoice_id: string;
  product_id: string | null;
  raw_description: string;
  quantity: number;
  uom_id: string | null;
  unit_price: number;
  vat_rate: number;
  amount: number;
  products: VatProduct | null;
};

type RawVatInvoiceItemRow = Omit<VatInvoiceItemRow, "products"> & {
  products: Relation<VatProduct>;
};

export type VatVerificationRow = {
  id: string;
  vat_invoice_id: string;
  verification_source: string;
  invoice_found: boolean;
  tax_code_matched: boolean;
  amount_matched: boolean;
  seller_tax_status: string;
  seller_risk_status: string;
  result: string;
  checked_at: string;
  note: string | null;
};

export type VatDocumentMatchRow = {
  id: string;
  vat_invoice_id: string;
  vat_invoice_item_id: string | null;
  purchase_order_item_id: string | null;
  goods_receipt_item_id: string | null;
  purchase_invoice_id: string | null;
  payment_id: string | null;
  matched_quantity: number | null;
  matched_amount: number | null;
  quantity_delta: number;
  amount_delta: number;
  match_status: string;
  matched_at: string;
  note: string | null;
};

export type VatInvoiceRow = {
  id: string;
  invoice_type: "INPUT" | "OUTPUT";
  supplier_id: string | null;
  customer_id: string | null;
  purchase_invoice_id: string | null;
  invoice_no: string;
  symbol: string;
  issue_date: string;
  seller_tax_code: string | null;
  buyer_tax_code: string | null;
  total_before_tax: number;
  vat_amount: number;
  total_amount: number;
  verification_status: string;
  risk_score: number;
  status: string;
  xml_file_url: string | null;
  xml_hash: string | null;
  note: string | null;
  suppliers: { id: string; name: string; tax_code: string | null } | null;
  customers: { id: string; full_name: string } | null;
  vat_invoice_items: VatInvoiceItemRow[];
  vat_invoice_verifications: VatVerificationRow[];
  vat_document_matches: VatDocumentMatchRow[];
};

type RawVatInvoiceRow = Omit<VatInvoiceRow, "suppliers" | "customers" | "vat_invoice_items"> & {
  suppliers: Relation<{ id: string; name: string; tax_code: string | null }>;
  customers: Relation<{ id: string; full_name: string }>;
  vat_invoice_items: RawVatInvoiceItemRow[] | null;
};

export type PurchaseOrderItemForVat = {
  id: string;
  po_id: string;
  product_id: string;
  ordered_quantity: number;
  unit_price: number;
  purchase_orders: { id: string; code: string; supplier_id: string; suppliers: { id: string; name: string } | null } | null;
  products: VatProduct | null;
};

type RawPurchaseOrderItemForVat = Omit<PurchaseOrderItemForVat, "purchase_orders" | "products"> & {
  purchase_orders: Relation<{ id: string; code: string; supplier_id: string; suppliers: Relation<{ id: string; name: string }> }>;
  products: Relation<VatProduct>;
};

export type GoodsReceiptItemForVat = {
  id: string;
  grn_id: string;
  product_id: string;
  batch_no: string | null;
  expiry_date: string | null;
  received_quantity: number;
  goods_receipt_notes: { id: string; code: string; po_id: string; received_date: string; status: string } | null;
  products: VatProduct | null;
};

type RawGoodsReceiptItemForVat = Omit<GoodsReceiptItemForVat, "goods_receipt_notes" | "products"> & {
  goods_receipt_notes: Relation<{ id: string; code: string; po_id: string; received_date: string; status: string }>;
  products: Relation<VatProduct>;
};

export type VatCoverageRow = {
  id: string;
  product_id: string;
  tax_period: string;
  verified_input_quantity: number;
  output_quantity: number;
  available_quantity: number;
  status: string;
  products: VatProduct | null;
};

type RawVatCoverageRow = Omit<VatCoverageRow, "products"> & { products: Relation<VatProduct> };

export type TaxAlertRow = {
  id: string;
  alert_type: string;
  severity: string;
  entity_type: string;
  entity_id: string | null;
  tax_period: string | null;
  message: string;
  recommendation: string | null;
  status: string;
  created_at: string;
  resolution_note: string | null;
};

export type TaxRuleRow = {
  id: string;
  code: string;
  version: number;
  name: string;
  description: string | null;
  severity: string;
  threshold_amount: number | null;
  threshold_days: number | null;
  is_active: boolean;
  effective_from: string;
  effective_to: string | null;
};

export type SupplierTaxProfileRow = {
  id: string;
  supplier_id: string;
  tax_code: string | null;
  risk_status: string;
  last_checked_at: string | null;
  source: string | null;
  note: string | null;
};

export async function getVatControlOverview() {
  const authorization = await requireVatRead();
  if (!authorization.success) return { error: authorization.error };

  const supabase = await createClient();
  const [
    invoices,
    suppliers,
    customers,
    products,
    poItems,
    grnItems,
    purchaseInvoices,
    coverage,
    alerts,
    rules,
    supplierProfiles,
  ] = await Promise.all([
    supabase
      .from("vat_invoices")
      .select("id, invoice_type, supplier_id, customer_id, purchase_invoice_id, invoice_no, symbol, issue_date, seller_tax_code, buyer_tax_code, total_before_tax, vat_amount, total_amount, verification_status, risk_score, status, xml_file_url, xml_hash, note, suppliers(id, name, tax_code), customers(id, full_name), vat_invoice_items(id, vat_invoice_id, product_id, raw_description, quantity, uom_id, unit_price, vat_rate, amount, products(id, name, unit)), vat_invoice_verifications(id, vat_invoice_id, verification_source, invoice_found, tax_code_matched, amount_matched, seller_tax_status, seller_risk_status, result, checked_at, note), vat_document_matches(id, vat_invoice_id, vat_invoice_item_id, purchase_order_item_id, goods_receipt_item_id, purchase_invoice_id, payment_id, matched_quantity, matched_amount, quantity_delta, amount_delta, match_status, matched_at, note)")
      .order("issue_date", { ascending: false })
      .limit(120),
    supabase.from("suppliers").select("id, name, tax_code, debt_balance").order("name"),
    supabase.from("customers").select("id, full_name, phone").order("full_name"),
    supabase.from("products").select("id, name, unit").eq("is_active", true).order("name"),
    supabase
      .from("purchase_order_items")
      .select("id, po_id, product_id, ordered_quantity, unit_price, purchase_orders(id, code, supplier_id, suppliers(id, name)), products(id, name, unit)")
      .order("id", { ascending: false })
      .limit(250),
    supabase
      .from("goods_receipt_items")
      .select("id, grn_id, product_id, batch_no, expiry_date, received_quantity, goods_receipt_notes(id, code, po_id, received_date, status), products(id, name, unit)")
      .order("id", { ascending: false })
      .limit(250),
    supabase
      .from("purchase_invoices")
      .select("id, invoice_no, po_id, grn_id, supplier_id, total_amount, invoice_date, status")
      .order("invoice_date", { ascending: false })
      .limit(120),
    supabase
      .from("vat_product_coverage")
      .select("id, product_id, tax_period, verified_input_quantity, output_quantity, available_quantity, status, products(id, name, unit)")
      .order("tax_period", { ascending: false })
      .limit(200),
    supabase
      .from("tax_compliance_alerts")
      .select("id, alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, status, created_at, resolution_note")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("tax_compliance_rules")
      .select("id, code, version, name, description, severity, threshold_amount, threshold_days, is_active, effective_from, effective_to")
      .order("code"),
    supabase
      .from("supplier_tax_profiles")
      .select("id, supplier_id, tax_code, risk_status, last_checked_at, source, note"),
  ]);

  const error = invoices.error || suppliers.error || customers.error || products.error || poItems.error || grnItems.error
    || purchaseInvoices.error || coverage.error || alerts.error || rules.error || supplierProfiles.error;
  if (error) {
    return {
      error: error.message,
      missingMigration: isSchemaError(error.message),
    };
  }

  const normalizedInvoices = ((invoices.data ?? []) as unknown as RawVatInvoiceRow[]).map((invoice) => ({
    ...invoice,
    suppliers: normalizeRelation(invoice.suppliers),
    customers: normalizeRelation(invoice.customers),
    total_before_tax: Number(invoice.total_before_tax ?? 0),
    vat_amount: Number(invoice.vat_amount ?? 0),
    total_amount: Number(invoice.total_amount ?? 0),
    risk_score: Number(invoice.risk_score ?? 0),
    vat_invoice_items: (invoice.vat_invoice_items ?? []).map((item) => ({
      ...item,
      quantity: Number(item.quantity ?? 0),
      unit_price: Number(item.unit_price ?? 0),
      vat_rate: Number(item.vat_rate ?? 0),
      amount: Number(item.amount ?? 0),
      products: normalizeRelation(item.products),
    })),
  })) as VatInvoiceRow[];

  const normalizedPoItems = ((poItems.data ?? []) as unknown as RawPurchaseOrderItemForVat[]).map((item) => {
    const order = normalizeRelation(item.purchase_orders);
    return {
      ...item,
      ordered_quantity: Number(item.ordered_quantity ?? 0),
      unit_price: Number(item.unit_price ?? 0),
      products: normalizeRelation(item.products),
      purchase_orders: order ? { ...order, suppliers: normalizeRelation(order.suppliers) } : null,
    };
  }) as PurchaseOrderItemForVat[];

  const normalizedGrnItems = ((grnItems.data ?? []) as unknown as RawGoodsReceiptItemForVat[]).map((item) => ({
    ...item,
    received_quantity: Number(item.received_quantity ?? 0),
    goods_receipt_notes: normalizeRelation(item.goods_receipt_notes),
    products: normalizeRelation(item.products),
  })) as GoodsReceiptItemForVat[];

  const normalizedCoverage = ((coverage.data ?? []) as unknown as RawVatCoverageRow[]).map((row) => ({
    ...row,
    verified_input_quantity: Number(row.verified_input_quantity ?? 0),
    output_quantity: Number(row.output_quantity ?? 0),
    available_quantity: Number(row.available_quantity ?? 0),
    products: normalizeRelation(row.products),
  })) as VatCoverageRow[];

  return {
    invoices: normalizedInvoices,
    suppliers: (suppliers.data ?? []) as VatSupplier[],
    customers: (customers.data ?? []) as VatCustomer[],
    products: (products.data ?? []) as VatProduct[],
    poItems: normalizedPoItems,
    grnItems: normalizedGrnItems,
    purchaseInvoices: purchaseInvoices.data ?? [],
    coverage: normalizedCoverage,
    alerts: (alerts.data ?? []) as TaxAlertRow[],
    rules: (rules.data ?? []) as TaxRuleRow[],
    supplierProfiles: (supplierProfiles.data ?? []) as SupplierTaxProfileRow[],
  };
}

export async function createVatInvoice(input: z.infer<typeof vatInvoiceSchema>): Promise<Result> {
  const authorization = await requireVatWrite();
  if (!authorization.success) return authorization;

  const parsed = vatInvoiceSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const lines = parsed.data.items.map((item) => {
    const amount = Number((item.quantity * item.unitPrice).toFixed(2));
    return {
      product_id: cleanUuid(item.productId),
      raw_description: item.rawDescription,
      quantity: item.quantity,
      uom_id: clean(item.uomId),
      unit_price: item.unitPrice,
      vat_rate: item.vatRate,
      amount,
    };
  });
  const totalBeforeTax = Number(lines.reduce((total, item) => total + item.amount, 0).toFixed(2));
  const vatAmount = Number(lines.reduce((total, item) => total + item.amount * item.vat_rate / 100, 0).toFixed(2));
  const totalAmount = Number((totalBeforeTax + vatAmount).toFixed(2));

  const supabase = await createClient();
  const { data: invoice, error: invoiceError } = await supabase
    .from("vat_invoices")
    .insert({
      invoice_type: parsed.data.invoiceType,
      supplier_id: cleanUuid(parsed.data.supplierId),
      customer_id: cleanUuid(parsed.data.customerId),
      invoice_no: parsed.data.invoiceNo,
      symbol: parsed.data.symbol,
      issue_date: parsed.data.issueDate,
      seller_tax_code: clean(parsed.data.sellerTaxCode),
      buyer_tax_code: clean(parsed.data.buyerTaxCode),
      total_before_tax: totalBeforeTax,
      vat_amount: vatAmount,
      total_amount: totalAmount,
      xml_file_url: clean(parsed.data.xmlFileUrl),
      xml_hash: clean(parsed.data.xmlHash),
      note: clean(parsed.data.note),
    })
    .select("id")
    .single();

  if (invoiceError || !invoice) return { success: false, error: invoiceError?.message ?? "Không thể tạo hóa đơn VAT." };

  const { error: itemError } = await supabase.from("vat_invoice_items").insert(lines.map((item) => ({
    ...item,
    vat_invoice_id: invoice.id,
  })));

  if (itemError) {
    await supabase.from("vat_invoices").delete().eq("id", invoice.id);
    return { success: false, error: itemError.message };
  }

  await supabase.rpc("calculate_vat_invoice_risk", { p_vat_invoice_id: invoice.id });
  refresh();
  return { success: true };
}

export async function verifyVatInvoice(input: z.infer<typeof verificationSchema>): Promise<Result> {
  const authorization = await requireVatWrite();
  if (!authorization.success) return authorization;

  const parsed = verificationSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const nextVerificationStatus =
    parsed.data.result === "PASS" ? "VERIFIED" : parsed.data.invoiceFound ? "NEEDS_REVIEW" : "NOT_FOUND";
  const nextStatus = parsed.data.result === "PASS" ? "VERIFIED" : "NEEDS_REVIEW";

  const supabase = await createClient();
  const { error: insertError } = await supabase.from("vat_invoice_verifications").insert({
    vat_invoice_id: parsed.data.vatInvoiceId,
    verification_source: parsed.data.verificationSource,
    invoice_found: parsed.data.invoiceFound,
    tax_code_matched: parsed.data.taxCodeMatched,
    amount_matched: parsed.data.amountMatched,
    seller_tax_status: parsed.data.sellerTaxStatus,
    seller_risk_status: parsed.data.sellerRiskStatus,
    result: parsed.data.result,
    note: clean(parsed.data.note),
  });
  if (insertError) return { success: false, error: insertError.message };

  const { error: updateError } = await supabase
    .from("vat_invoices")
    .update({ verification_status: nextVerificationStatus, status: nextStatus })
    .eq("id", parsed.data.vatInvoiceId);
  if (updateError) return { success: false, error: updateError.message };

  await supabase.rpc("calculate_vat_invoice_risk", { p_vat_invoice_id: parsed.data.vatInvoiceId });
  refresh();
  return { success: true };
}

export async function createVatDocumentMatch(input: z.infer<typeof documentMatchSchema>): Promise<Result> {
  const authorization = await requireVatWrite();
  if (!authorization.success) return authorization;

  const parsed = documentMatchSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  let quantityDelta = 0;
  let amountDelta = 0;
  const vatItemId = cleanUuid(parsed.data.vatInvoiceItemId);

  if (vatItemId) {
    const { data: item } = await supabase
      .from("vat_invoice_items")
      .select("quantity, amount")
      .eq("id", vatItemId)
      .single();
    const matchedQuantity = typeof parsed.data.matchedQuantity === "number" ? parsed.data.matchedQuantity : Number(item?.quantity ?? 0);
    const matchedAmount = typeof parsed.data.matchedAmount === "number" ? parsed.data.matchedAmount : Number(item?.amount ?? 0);
    quantityDelta = Number((Number(item?.quantity ?? 0) - matchedQuantity).toFixed(3));
    amountDelta = Number((Number(item?.amount ?? 0) - matchedAmount).toFixed(2));
  }

  const { error } = await supabase.from("vat_document_matches").insert({
    vat_invoice_id: parsed.data.vatInvoiceId,
    vat_invoice_item_id: vatItemId,
    purchase_order_item_id: cleanUuid(parsed.data.purchaseOrderItemId),
    goods_receipt_item_id: cleanUuid(parsed.data.goodsReceiptItemId),
    purchase_invoice_id: cleanUuid(parsed.data.purchaseInvoiceId),
    payment_id: cleanUuid(parsed.data.paymentId),
    matched_quantity: typeof parsed.data.matchedQuantity === "number" ? parsed.data.matchedQuantity : null,
    matched_amount: typeof parsed.data.matchedAmount === "number" ? parsed.data.matchedAmount : null,
    quantity_delta: quantityDelta,
    amount_delta: amountDelta,
    match_status: parsed.data.matchStatus,
    note: clean(parsed.data.note),
  });

  if (error) return { success: false, error: error.message };

  await supabase.rpc("calculate_vat_invoice_risk", { p_vat_invoice_id: parsed.data.vatInvoiceId });
  refresh();
  return { success: true };
}

export async function upsertSupplierTaxProfile(input: z.infer<typeof supplierTaxProfileSchema>): Promise<Result> {
  const authorization = await requireVatWrite();
  if (!authorization.success) return authorization;

  const parsed = supplierTaxProfileSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("supplier_tax_profiles").upsert({
    supplier_id: parsed.data.supplierId,
    tax_code: clean(parsed.data.taxCode),
    risk_status: parsed.data.riskStatus,
    source: clean(parsed.data.source),
    note: clean(parsed.data.note),
    last_checked_at: new Date().toISOString(),
  }, { onConflict: "supplier_id" });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function refreshVatCoverage(period?: string): Promise<Result> {
  const authorization = await requireVatWrite();
  if (!authorization.success) return authorization;

  const supabase = await createClient();
  const { error } = await supabase.rpc("refresh_vat_product_coverage", {
    p_period: period || new Date().toISOString().slice(0, 10),
  });
  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function generateVatAlerts(): Promise<Result> {
  const authorization = await requireVatWrite();
  if (!authorization.success) return authorization;

  const supabase = await createClient();
  const { error } = await supabase.rpc("generate_vat_compliance_alerts");
  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function resolveTaxAlert(alertId: string, note?: string): Promise<Result> {
  const authorization = await requireVatWrite();
  if (!authorization.success) return authorization;

  const parsed = uuid.safeParse(alertId);
  if (!parsed.success) return { success: false, error: "Cảnh báo không hợp lệ." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("tax_compliance_alerts")
    .update({
      status: "RESOLVED",
      resolved_at: new Date().toISOString(),
      resolution_note: clean(note),
    })
    .eq("id", parsed.data);

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function createTaxRule(input: z.infer<typeof taxRuleSchema>): Promise<Result> {
  const authorization = await requireVatApprove();
  if (!authorization.success) return authorization;

  const parsed = taxRuleSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("tax_compliance_rules").insert({
    code: parsed.data.code,
    version: parsed.data.version,
    name: parsed.data.name,
    description: clean(parsed.data.description),
    severity: parsed.data.severity,
    threshold_amount: typeof parsed.data.thresholdAmount === "number" ? parsed.data.thresholdAmount : null,
    threshold_days: typeof parsed.data.thresholdDays === "number" ? parsed.data.thresholdDays : null,
    effective_from: parsed.data.effectiveFrom,
    effective_to: clean(parsed.data.effectiveTo),
    is_active: parsed.data.isActive,
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}
