"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUserRBAC, hasPermission } from "@/lib/rbac";
import { createClient } from "@/supabase-clients/server";

type Result = { success: true } | { success: false; error: string };
type Relation<T> = T | T[] | null | undefined;

const uuid = z.string().uuid("Dữ liệu tham chiếu không hợp lệ.");
const optionalText = z.string().trim().max(250).optional().or(z.literal(""));
const money = z.coerce.number().min(0, "Số tiền không hợp lệ.");
const quantity = z.coerce.number().positive("Số lượng phải lớn hơn 0.");

const supplierSchema = z.object({
  name: z.string().trim().min(2, "Tên nhà cung cấp là bắt buộc.").max(160),
  tax_code: optionalText,
  phone: optionalText,
  address: optionalText,
});

const warehouseSchema = z.object({
  name: z.string().trim().min(2, "Tên kho/bãi là bắt buộc.").max(120),
  address: optionalText,
});

const purchaseOrderSchema = z.object({
  code: optionalText,
  supplierId: uuid,
  items: z.array(z.object({
    productId: uuid,
    orderedQuantity: quantity,
    unitPrice: money,
  })).min(1, "PO phải có ít nhất một mặt hàng."),
});

const goodsReceiptSchema = z.object({
  code: optionalText,
  poId: uuid,
  warehouseId: uuid,
  receivedDate: z.string().trim().min(1, "Ngày nhận hàng là bắt buộc."),
  items: z.array(z.object({
    productId: uuid,
    batchNo: optionalText,
    expiryDate: optionalText,
    receivedQuantity: quantity,
    note: optionalText,
  })).min(1, "Phiếu nhập phải có ít nhất một mặt hàng."),
});

const purchaseInvoiceSchema = z.object({
  invoiceNo: z.string().trim().min(1, "Số hóa đơn là bắt buộc.").max(80),
  poId: uuid,
  grnId: uuid,
  items: z.array(z.object({
    productId: uuid,
    invoicedQuantity: quantity,
    unitPrice: money,
  })).min(1, "Hóa đơn phải có ít nhất một mặt hàng."),
});

const paymentSchema = z.object({
  supplierId: uuid,
  amount: z.coerce.number().positive("Số tiền thanh toán phải lớn hơn 0."),
  paymentDate: z.string().trim().min(1, "Ngày thanh toán là bắt buộc."),
  note: optionalText,
});

function clean(value: string | undefined) {
  return value?.trim() || null;
}

function documentCode(prefix: string) {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${prefix}-${yyyy}${mm}${dd}-${randomUUID().slice(0, 6).toUpperCase()}`;
}

function normalizeRelation<T>(relation: Relation<T>): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation ?? null;
}

async function requireProcurementWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "PROCUREMENT", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền thực hiện nghiệp vụ mua hàng." };
}

async function requireReceivingWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "RECEIVING", "WRITE") || hasPermission(rbac, "PROCUREMENT", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền ghi nhận nhập kho." };
}

async function requireSupplierPaymentWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "PROCUREMENT", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền ghi nhận thanh toán nhà cung cấp." };
}

function refresh() {
  revalidatePath("/mua-hang");
}

export type ProcurementProduct = {
  id: string;
  name: string;
  unit: string;
  wholesale_price: number;
};

export type ProcurementSupplier = {
  id: string;
  name: string;
  tax_code: string | null;
  phone: string | null;
  address: string | null;
  debt_balance: number;
};

export type ProcurementWarehouse = {
  id: string;
  name: string;
  address: string | null;
};

export type PurchaseOrderRow = {
  id: string;
  code: string;
  supplier_id: string;
  total_amount: number | null;
  status: string;
  created_at: string;
  suppliers: { id: string; name: string } | null;
  purchase_order_items: {
    id: string;
    product_id: string;
    ordered_quantity: number;
    unit_price: number | null;
    products: { id: string; name: string; unit: string } | null;
  }[];
};

type RawPurchaseOrderItem = Omit<PurchaseOrderRow["purchase_order_items"][number], "products"> & {
  products: Relation<{ id: string; name: string; unit: string }>;
};

type RawPurchaseOrderRow = Omit<PurchaseOrderRow, "suppliers" | "purchase_order_items"> & {
  suppliers: Relation<{ id: string; name: string }>;
  purchase_order_items: RawPurchaseOrderItem[] | null;
};

export type GoodsReceiptRow = {
  id: string;
  code: string;
  po_id: string;
  warehouse_id: string;
  received_date: string;
  status: string;
  purchase_orders: { id: string; code: string; supplier_id: string } | null;
  warehouses: { id: string; name: string } | null;
  goods_receipt_items: {
    id: string;
    product_id: string;
    batch_no: string | null;
    expiry_date: string | null;
    received_quantity: number;
    note: string | null;
    products: { id: string; name: string; unit: string } | null;
  }[];
};

type RawGoodsReceiptItem = Omit<GoodsReceiptRow["goods_receipt_items"][number], "products"> & {
  products: Relation<{ id: string; name: string; unit: string }>;
};

type RawGoodsReceiptRow = Omit<GoodsReceiptRow, "purchase_orders" | "warehouses" | "goods_receipt_items"> & {
  purchase_orders: Relation<{ id: string; code: string; supplier_id: string }>;
  warehouses: Relation<{ id: string; name: string }>;
  goods_receipt_items: RawGoodsReceiptItem[] | null;
};

export type PurchaseInvoiceRow = {
  id: string;
  invoice_no: string;
  po_id: string;
  grn_id: string;
  supplier_id: string;
  total_amount: number;
  invoice_date: string;
  status: string;
  suppliers: { id: string; name: string } | null;
  purchase_orders: { id: string; code: string } | null;
  goods_receipt_notes: { id: string; code: string } | null;
  purchase_invoice_items: {
    id: string;
    product_id: string;
    invoiced_quantity: number;
    unit_price: number | null;
    products: { id: string; name: string; unit: string } | null;
  }[];
};

type RawPurchaseInvoiceItem = Omit<PurchaseInvoiceRow["purchase_invoice_items"][number], "products"> & {
  products: Relation<{ id: string; name: string; unit: string }>;
};

type RawPurchaseInvoiceRow = Omit<PurchaseInvoiceRow, "suppliers" | "purchase_orders" | "goods_receipt_notes" | "purchase_invoice_items"> & {
  suppliers: Relation<{ id: string; name: string }>;
  purchase_orders: Relation<{ id: string; code: string }>;
  goods_receipt_notes: Relation<{ id: string; code: string }>;
  purchase_invoice_items: RawPurchaseInvoiceItem[] | null;
};

export type SupplierLedgerEntry = {
  id: string;
  supplier_id: string;
  entry_type: string;
  debit_amount: number;
  credit_amount: number;
  entry_date: string;
  note: string | null;
  suppliers: { id: string; name: string } | null;
};

type RawSupplierLedgerEntry = Omit<SupplierLedgerEntry, "suppliers"> & {
  suppliers: Relation<{ id: string; name: string }>;
};

export async function getProcurementOverview() {
  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const canViewFinancials = hasPermission(rbac, "PROCUREMENT", "READ") || hasPermission(rbac, "ACCOUNTING", "READ");
  const orderSelect = canViewFinancials
    ? "id, code, supplier_id, total_amount, status, created_at, suppliers(id, name), purchase_order_items(id, product_id, ordered_quantity, unit_price, products(id, name, unit))"
    : "id, code, supplier_id, status, created_at, suppliers(id, name), purchase_order_items(id, product_id, ordered_quantity, products(id, name, unit))";

  const [orders, receipts, invoices, suppliers, products, warehouses, ledger] = await Promise.all([
    supabase
      .from("purchase_orders")
      .select(orderSelect)
      .order("created_at", { ascending: false }),
    supabase
      .from("goods_receipt_notes")
      .select("id, code, po_id, warehouse_id, received_date, status, purchase_orders(id, code, supplier_id), warehouses(id, name), goods_receipt_items(id, product_id, batch_no, expiry_date, received_quantity, note, products(id, name, unit))")
      .order("received_date", { ascending: false }),
    canViewFinancials
      ? supabase
        .from("purchase_invoices")
        .select("id, invoice_no, po_id, grn_id, supplier_id, total_amount, invoice_date, status, suppliers(id, name), purchase_orders(id, code), goods_receipt_notes(id, code), purchase_invoice_items(id, product_id, invoiced_quantity, unit_price, products(id, name, unit))")
        .order("invoice_date", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("suppliers")
      .select(canViewFinancials ? "id, name, tax_code, phone, address, debt_balance" : "id, name, tax_code, phone, address")
      .order(canViewFinancials ? "debt_balance" : "name", { ascending: !canViewFinancials }),
    supabase
      .from("products")
      .select("id, name, unit, wholesale_price")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("warehouses")
      .select("id, name, address")
      .order("name"),
    canViewFinancials
      ? supabase
        .from("supplier_ledger_entries")
        .select("id, supplier_id, entry_type, debit_amount, credit_amount, entry_date, note, suppliers(id, name)")
        .order("entry_date", { ascending: false })
        .limit(20)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const error = orders.error || receipts.error || invoices.error || suppliers.error || products.error || warehouses.error || ledger.error;
  if (error) return { error: error.message };

  const supplierRows = ((suppliers.data ?? []) as unknown as (Omit<ProcurementSupplier, "debt_balance"> & { debt_balance?: number })[])
    .map((supplier) => ({ ...supplier, debt_balance: canViewFinancials ? Number(supplier.debt_balance ?? 0) : 0 }));
  const normalizedOrders = ((orders.data ?? []) as unknown as RawPurchaseOrderRow[]).map((order) => ({
    ...order,
    total_amount: canViewFinancials ? Number(order.total_amount ?? 0) : null,
    suppliers: normalizeRelation(order.suppliers),
    purchase_order_items: (order.purchase_order_items ?? []).map((item) => ({
      ...item,
      unit_price: canViewFinancials ? Number(item.unit_price ?? 0) : null,
      products: normalizeRelation(item.products),
    })),
  })) as PurchaseOrderRow[];
  const normalizedReceipts = ((receipts.data ?? []) as unknown as RawGoodsReceiptRow[]).map((receipt) => ({
    ...receipt,
    purchase_orders: normalizeRelation(receipt.purchase_orders),
    warehouses: normalizeRelation(receipt.warehouses),
    goods_receipt_items: (receipt.goods_receipt_items ?? []).map((item) => ({
      ...item,
      products: normalizeRelation(item.products),
    })),
  })) as GoodsReceiptRow[];
  const normalizedInvoices = ((invoices.data ?? []) as unknown as RawPurchaseInvoiceRow[]).map((invoice) => ({
    ...invoice,
    suppliers: normalizeRelation(invoice.suppliers),
    purchase_orders: normalizeRelation(invoice.purchase_orders),
    goods_receipt_notes: normalizeRelation(invoice.goods_receipt_notes),
    purchase_invoice_items: (invoice.purchase_invoice_items ?? []).map((item) => ({
      ...item,
      products: normalizeRelation(item.products),
    })),
  })) as PurchaseInvoiceRow[];
  const ledgerRows = ((ledger.data ?? []) as unknown as RawSupplierLedgerEntry[]).map((entry) => ({
    ...entry,
    suppliers: normalizeRelation(entry.suppliers),
  })) as SupplierLedgerEntry[];

  return {
    orders: normalizedOrders,
    receipts: normalizedReceipts,
    invoices: normalizedInvoices,
    suppliers: supplierRows,
    products: (products.data ?? []) as ProcurementProduct[],
    warehouses: (warehouses.data ?? []) as ProcurementWarehouse[],
    ledger: ledgerRows,
    totalDebt: canViewFinancials ? supplierRows.reduce((total, supplier) => total + Number(supplier.debt_balance), 0) : 0,
  };
}

export async function createSupplier(input: z.infer<typeof supplierSchema>): Promise<Result> {
  const authorization = await requireProcurementWrite();
  if (!authorization.success) return authorization;

  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("suppliers").insert({
    name: parsed.data.name,
    tax_code: clean(parsed.data.tax_code),
    phone: clean(parsed.data.phone),
    address: clean(parsed.data.address),
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function createWarehouse(input: z.infer<typeof warehouseSchema>): Promise<Result> {
  const authorization = await requireReceivingWrite();
  if (!authorization.success) return authorization;

  const parsed = warehouseSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("warehouses").insert({
    name: parsed.data.name,
    address: clean(parsed.data.address),
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function createPurchaseOrder(input: z.infer<typeof purchaseOrderSchema>): Promise<Result> {
  const authorization = await requireProcurementWrite();
  if (!authorization.success) return authorization;

  const parsed = purchaseOrderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: order, error: orderError } = await supabase
    .from("purchase_orders")
    .insert({
      code: clean(parsed.data.code) ?? documentCode("PO"),
      supplier_id: parsed.data.supplierId,
    })
    .select("id")
    .single();

  if (orderError || !order) return { success: false, error: orderError?.message ?? "Không thể tạo PO." };

  const { error: itemError } = await supabase.from("purchase_order_items").insert(parsed.data.items.map((item) => ({
    po_id: order.id,
    product_id: item.productId,
    ordered_quantity: item.orderedQuantity,
    unit_price: item.unitPrice,
  })));

  if (itemError) {
    await supabase.from("purchase_orders").delete().eq("id", order.id);
    return { success: false, error: itemError.message };
  }

  refresh();
  return { success: true };
}

export async function createGoodsReceipt(input: z.infer<typeof goodsReceiptSchema>): Promise<Result> {
  const authorization = await requireReceivingWrite();
  if (!authorization.success) return authorization;

  const parsed = goodsReceiptSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: receipt, error: receiptError } = await supabase
    .from("goods_receipt_notes")
    .insert({
      code: clean(parsed.data.code) ?? documentCode("GRN"),
      po_id: parsed.data.poId,
      warehouse_id: parsed.data.warehouseId,
      received_date: parsed.data.receivedDate,
    })
    .select("id")
    .single();

  if (receiptError || !receipt) return { success: false, error: receiptError?.message ?? "Không thể tạo phiếu nhập." };

  const { error: itemError } = await supabase.from("goods_receipt_items").insert(parsed.data.items.map((item) => ({
    grn_id: receipt.id,
    product_id: item.productId,
    batch_no: clean(item.batchNo),
    expiry_date: clean(item.expiryDate),
    received_quantity: item.receivedQuantity,
    note: clean(item.note),
  })));

  if (itemError) {
    await supabase.from("goods_receipt_notes").delete().eq("id", receipt.id);
    return { success: false, error: itemError.message };
  }

  refresh();
  return { success: true };
}

export async function createPurchaseInvoice(input: z.infer<typeof purchaseInvoiceSchema>): Promise<Result> {
  const authorization = await requireProcurementWrite();
  if (!authorization.success) return authorization;

  const parsed = purchaseInvoiceSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data: order, error: orderError } = await supabase
    .from("purchase_orders")
    .select("supplier_id")
    .eq("id", parsed.data.poId)
    .single();

  if (orderError || !order) return { success: false, error: orderError?.message ?? "Không tìm thấy PO." };

  const totalAmount = parsed.data.items.reduce((total, item) => total + item.invoicedQuantity * item.unitPrice, 0);
  const { data: invoice, error: invoiceError } = await supabase
    .from("purchase_invoices")
    .insert({
      invoice_no: parsed.data.invoiceNo,
      po_id: parsed.data.poId,
      grn_id: parsed.data.grnId,
      supplier_id: order.supplier_id,
      total_amount: totalAmount,
    })
    .select("id")
    .single();

  if (invoiceError || !invoice) return { success: false, error: invoiceError?.message ?? "Không thể tạo hóa đơn mua hàng." };

  const { error: itemError } = await supabase.from("purchase_invoice_items").insert(parsed.data.items.map((item) => ({
    purchase_invoice_id: invoice.id,
    product_id: item.productId,
    invoiced_quantity: item.invoicedQuantity,
    unit_price: item.unitPrice,
  })));

  if (itemError) {
    await supabase.from("purchase_invoices").delete().eq("id", invoice.id);
    return { success: false, error: itemError.message };
  }

  refresh();
  return { success: true };
}

export async function approvePurchaseOrder(purchaseOrderId: string) {
  const authorization = await requireProcurementWrite();
  if (!authorization.success) throw new Error(authorization.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_purchase_order", { p_po_id: purchaseOrderId });
  if (error) throw new Error(error.message);
  refresh();
}

export async function postGoodsReceipt(goodsReceiptId: string) {
  const authorization = await requireReceivingWrite();
  if (!authorization.success) throw new Error(authorization.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("post_goods_receipt", { p_grn_id: goodsReceiptId });
  if (error) throw new Error(error.message);
  refresh();
}

export async function postPurchaseInvoice(invoiceId: string) {
  const authorization = await requireProcurementWrite();
  if (!authorization.success) throw new Error(authorization.error);

  const supabase = await createClient();
  const { error } = await supabase.rpc("post_purchase_invoice", { p_invoice_id: invoiceId });
  if (error) throw new Error(error.message);
  refresh();
}

export async function recordSupplierPayment(input: z.infer<typeof paymentSchema>): Promise<Result> {
  const authorization = await requireSupplierPaymentWrite();
  if (!authorization.success) return authorization;

  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_supplier_payment", {
    p_supplier_id: parsed.data.supplierId,
    p_amount: parsed.data.amount,
    p_payment_date: parsed.data.paymentDate,
    p_note: clean(parsed.data.note),
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}
