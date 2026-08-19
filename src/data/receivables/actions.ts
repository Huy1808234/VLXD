"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getUserRBAC, hasPermission, type UserRBAC } from "@/lib/rbac";
import { createClient } from "@/supabase-clients/server";

type Result = { success: true } | { success: false; error: string };
type Relation<T> = T | T[] | null | undefined;
type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

const uuid = z.string().uuid("Dữ liệu tham chiếu không hợp lệ.");
const optionalText = z.string().trim().max(500).optional().or(z.literal(""));
const money = z.coerce.number().min(0, "Số tiền không hợp lệ.");
const positiveMoney = z.coerce.number().positive("Số tiền phải lớn hơn 0.");
const quantity = z.coerce.number().positive("Số lượng phải lớn hơn 0.");

const customerSchema = z.object({
  code: optionalText,
  fullName: z.string().trim().min(2, "Tên khách hàng là bắt buộc.").max(180),
  phone: optionalText,
  taxCode: optionalText,
  address: optionalText,
  salespersonId: z.string().uuid().optional().or(z.literal("")),
  customerType: z.enum(["CONG_TRINH", "VANG_LAI"]).default("CONG_TRINH"),
  creditLimit: money.default(0),
  paymentTermDays: z.coerce.number().int().min(0).default(0),
  status: z.enum(["ACTIVE", "NEEDS_REVIEW", "BLOCKED", "INACTIVE"]).default("ACTIVE"),
});

const salesInvoiceSchema = z.object({
  code: optionalText,
  customerId: uuid,
  invoiceDate: z.string().trim().min(1, "Ngày hóa đơn là bắt buộc."),
  dueDate: optionalText,
  items: z.array(z.object({
    productId: uuid,
    quantity,
    uomId: optionalText,
    unitPrice: money,
    vatRate: z.coerce.number().min(0).max(20).default(10),
  })).min(1, "Hóa đơn phải có ít nhất một dòng."),
});

const paymentSchema = z.object({
  customerId: uuid,
  amount: positiveMoney,
  paymentDate: z.string().trim().min(1, "Ngày thu tiền là bắt buộc."),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "CARD", "OFFSET", "OTHER"]).default("CASH"),
  referenceNo: optionalText,
  note: optionalText,
  idempotencyKey: optionalText,
});

const creditProfileSchema = z.object({
  customerId: uuid,
  creditLimit: money,
  paymentTermDays: z.coerce.number().int().min(0),
  blocked: z.coerce.boolean(),
  note: optionalText,
});

const salespersonAssignmentSchema = z.object({
  customerId: uuid,
  salespersonId: z.string().uuid().optional().or(z.literal("")),
});

const voidPaymentSchema = z.object({
  paymentId: uuid,
  reason: z.string().trim().min(3, "Vui lòng nhập lý do reverse payment.").max(500),
});

function clean(value: string | undefined) {
  return value?.trim() || null;
}

function normalizeRelation<T>(relation: Relation<T>): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation ?? null;
}

function documentCode(prefix: string) {
  const now = new Date();
  return `${prefix}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${randomUUID().slice(0, 6).toUpperCase()}`;
}

function refresh() {
  revalidatePath("/cong-no-khach-hang");
}

async function requireReceivablesRead(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "RECEIVABLES", "READ") || hasPermission(rbac, "SALES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền xem công nợ khách hàng." };
}

async function requireReceivablesWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền ghi nghiệp vụ công nợ khách hàng." };
}

async function requireCustomerWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "SALES", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền tạo khách hàng." };
}

async function requireReceivablesApprove(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "RECEIVABLES", "APPROVE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền cập nhật hạn mức công nợ." };
}

function isSchemaError(message: string) {
  return message.includes("schema cache") || message.includes("Could not find the table") || message.includes("does not exist");
}

function canViewAllCustomers(rbac: UserRBAC) {
  return rbac?.roleName === "Admin" || rbac?.roleName === "KeToan";
}

async function requireCustomerScopeManagement(): Promise<Result> {
  const rbac = await getUserRBAC();
  return canViewAllCustomers(rbac)
    ? { success: true }
    : { success: false, error: "Ban chi co the thao tac tren khach hang duoc gan cho minh." };
}

async function getCurrentEmployeeId(supabase: SupabaseServerClient) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("user_profiles")
    .select("employee_id")
    .eq("id", user.id)
    .maybeSingle();

  return data?.employee_id ?? null;
}

export type ReceivableCustomer = {
  id: string;
  code: string | null;
  full_name: string;
  phone: string | null;
  tax_code: string | null;
  customer_type: string;
  address: string | null;
  credit_limit: number;
  payment_term_days: number;
  salesperson_id: string | null;
  status: string;
};

export type ReceivableProduct = {
  id: string;
  name: string;
  unit: string;
  retail_price: number;
};

export type ReceivableEmployee = {
  id: string;
  employee_code: string;
  full_name: string;
};

export type SalesInvoiceItemRow = {
  id: string;
  sales_invoice_id: string;
  product_id: string;
  quantity: number;
  uom_id: string | null;
  unit_price: number;
  vat_rate: number;
  line_amount: number;
  products: { id: string; name: string; unit: string } | null;
};

type RawSalesInvoiceItemRow = Omit<SalesInvoiceItemRow, "products"> & {
  products: Relation<{ id: string; name: string; unit: string }>;
};

export type SalesInvoiceRow = {
  id: string;
  code: string;
  customer_id: string;
  vat_invoice_id: string | null;
  invoice_date: string;
  due_date: string | null;
  total_before_tax: number;
  vat_amount: number;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  status: string;
  customers: { id: string; full_name: string; code: string | null; phone: string | null } | null;
  sales_invoice_items: SalesInvoiceItemRow[];
};

type RawSalesInvoiceRow = Omit<SalesInvoiceRow, "customers" | "sales_invoice_items"> & {
  customers: Relation<{ id: string; full_name: string; code: string | null; phone: string | null }>;
  sales_invoice_items: RawSalesInvoiceItemRow[] | null;
};

export type CustomerPaymentRow = {
  id: string;
  code: string;
  customer_id: string;
  payment_date: string;
  payment_method: string;
  bank_account_id: string | null;
  amount: number;
  allocated_amount: number;
  unapplied_amount: number;
  reference_no: string | null;
  note: string | null;
  status: string;
  idempotency_key: string | null;
  voided_at: string | null;
  voided_by: string | null;
  void_note: string | null;
  created_by: string | null;
  created_at: string;
  customers: { id: string; full_name: string; code: string | null } | null;
  payment_allocations: PaymentAllocationRow[];
};

export type PaymentAllocationRow = {
  id: string;
  invoice_id: string;
  allocated_amount: number;
  sales_invoices: {
    id: string;
    code: string;
    invoice_date?: string | null;
    due_date?: string | null;
    total_amount?: number | null;
    outstanding_amount?: number | null;
    status?: string | null;
  } | null;
};

type RawPaymentAllocationRow = Omit<PaymentAllocationRow, "sales_invoices"> & {
  sales_invoices: Relation<{
    id: string;
    code: string;
    invoice_date?: string | null;
    due_date?: string | null;
    total_amount?: number | null;
    outstanding_amount?: number | null;
    status?: string | null;
  }>;
};

type RawCustomerPaymentRow = Omit<CustomerPaymentRow, "customers" | "allocated_amount" | "payment_allocations"> & {
  customers: Relation<{ id: string; full_name: string; code: string | null }>;
  payment_allocations: RawPaymentAllocationRow[] | null;
};

export type CustomerCreditProfileRow = {
  id: string;
  customer_id: string;
  credit_limit: number;
  payment_term_days: number;
  current_debt: number;
  invoice_outstanding_amount: number;
  unapplied_credit_amount: number;
  net_receivable_amount: number;
  blocked: boolean;
  note: string | null;
};

export type ReceivableAgingRow = {
  customer_id: string;
  customer_code: string;
  customer_name: string;
  credit_limit: number;
  total_debt: number;
  invoice_outstanding_amount: number;
  unapplied_credit_amount: number;
  net_receivable_amount: number;
  not_due: number;
  due_1_30: number;
  due_31_60: number;
  due_61_90: number;
  due_over_90: number;
  latest_due_date: string | null;
};

export type CreditCheckLogRow = {
  id: string;
  customer_id: string;
  sales_order_id?: string | null;
  sales_invoice_id: string | null;
  current_debt: number;
  new_order_amount: number;
  projected_debt: number;
  credit_limit: number;
  result: string;
  checked_at: string;
  note: string | null;
  customers: { id: string; full_name: string } | null;
};

type RawCreditCheckLogRow = Omit<CreditCheckLogRow, "customers"> & {
  customers: Relation<{ id: string; full_name: string }>;
};

export type Customer360Params = {
  q?: string;
  hasDebt?: string;
  overdue?: string;
  agingBucket?: string;
  salespersonId?: string;
  notDue?: string;
  due1_30?: string;
  due31_60?: string;
  due61_90?: string;
  dueOver90?: string;
  hasAdvance?: string;
  overCredit?: string;
  blocked?: string;
  status?: string;
  minNetReceivable?: string;
  maxNetReceivable?: string;
  lastActivityFrom?: string;
  lastActivityTo?: string;
  page?: string;
  pageSize?: string;
  sort?: string;
  direction?: string;
};

export type Customer360Metrics = {
  invoice_outstanding_amount: number;
  unapplied_credit_amount: number;
  net_receivable_amount: number;
  overdue_amount: number;
  not_due: number;
  due_1_30: number;
  due_31_60: number;
  due_61_90: number;
  due_over_90: number;
  total_debt: number;
  latest_due_date: string | null;
};

export type Customer360Row = ReceivableCustomer & Customer360Metrics & {
  sales_name: string | null;
  payment_term_days_effective: number;
  blocked: boolean;
  available_credit: number;
  last_activity_date: string | null;
  recent_invoices: SalesInvoiceRow[];
  recent_payments: CustomerPaymentRow[];
  recent_sales_orders: {
    id: string;
    code: string;
    order_date: string;
    status: string;
    total_amount: number;
  }[];
  recent_credit_checks: CreditCheckLogRow[];
  timeline: { id: string; label: string; date: string | null; status: string }[];
};

export type Customer360WorkspaceData = {
  customers: Customer360Row[];
  employees: ReceivableEmployee[];
  summary: {
    invoice_outstanding_amount: number;
    unapplied_credit_amount: number;
    net_receivable_amount: number;
    overdue_amount: number;
    over_credit_count: number;
  };
  total: number;
  page: number;
  pageSize: number;
  params: Required<Pick<Customer360Params, "q" | "sort" | "direction">> & Customer360Params;
  capabilities: {
    canWrite: boolean;
    canCreateCustomer: boolean;
    canApprove: boolean;
    canViewSensitive: boolean;
  };
};

export type Customer360DetailData = {
  customer: Customer360Row;
  invoices: SalesInvoiceRow[];
  payments: CustomerPaymentRow[];
  creditLogs: CreditCheckLogRow[];
  ledgerEntries: {
    id: string;
    entry_type: string;
    debit_amount: number;
    credit_amount: number;
    entry_date: string;
    note: string | null;
    sales_invoice_id: string | null;
    payment_id: string | null;
  }[];
};

export type CustomerPaymentAllocationStatus = "FULLY_ALLOCATED" | "PARTIALLY_ALLOCATED" | "UNAPPLIED";

export type CustomerPaymentParams = {
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  paymentMethod?: string;
  allocationStatus?: string;
  bankAccountId?: string;
  fullyAllocated?: string;
  partiallyAllocated?: string;
  unapplied?: string;
  posted?: string;
  voided?: string;
  createdBy?: string;
  customerId?: string;
  minAmount?: string;
  maxAmount?: string;
  hasEvidence?: string;
  page?: string;
  pageSize?: string;
  sort?: string;
  direction?: string;
};

export type CustomerPaymentLedgerEntry = {
  id: string;
  customer_id: string;
  sales_invoice_id: string | null;
  payment_id: string | null;
  entry_type: string;
  debit_amount: number;
  credit_amount: number;
  entry_date: string;
  note: string | null;
  created_at: string;
};

export type CustomerPaymentTimelineItem = {
  id: string;
  label: string;
  date: string | null;
  status: string;
};

export type CustomerPaymentWorkspaceRow = CustomerPaymentRow & {
  allocation_status: CustomerPaymentAllocationStatus;
  bank_account_label: string;
  created_by_label: string;
  ledger_entries: CustomerPaymentLedgerEntry[];
  has_evidence: boolean | null;
  timeline: CustomerPaymentTimelineItem[];
};

export type CustomerPaymentFormInvoice = {
  id: string;
  code: string;
  customer_id: string;
  invoice_date: string;
  due_date: string | null;
  total_amount: number;
  outstanding_amount: number;
  status: string;
};

export type CustomerPaymentWorkspaceData = {
  payments: CustomerPaymentWorkspaceRow[];
  customers: ReceivableCustomer[];
  paymentMethods: { value: string; label: string }[];
  bankAccounts: { value: string; label: string }[];
  creators: { value: string; label: string }[];
  summary: {
    total_received_amount: number;
    total_allocated_amount: number;
    total_unapplied_amount: number;
    needs_processing_count: number;
    reversed_count: number;
  };
  total: number;
  page: number;
  pageSize: number;
  params: Required<Pick<CustomerPaymentParams, "q" | "sort" | "direction">> & CustomerPaymentParams;
  contractWarnings: string[];
  capabilities: {
    canWrite: boolean;
    canReverse: boolean;
    canViewSensitive: boolean;
  };
};

export type CustomerPaymentDetailData = {
  payment: CustomerPaymentWorkspaceRow;
  openInvoices: CustomerPaymentFormInvoice[];
  contractWarnings: string[];
  capabilities: CustomerPaymentWorkspaceData["capabilities"];
};

const customerSelect = "id, code, full_name, phone, tax_code, customer_type, address, credit_limit, payment_term_days, salesperson_id, status";
const invoiceSelect = "id, code, customer_id, vat_invoice_id, invoice_date, due_date, total_before_tax, vat_amount, total_amount, paid_amount, outstanding_amount, status, customers(id, full_name, code, phone), sales_invoice_items(id, sales_invoice_id, product_id, quantity, uom_id, unit_price, vat_rate, line_amount, products(id, name, unit))";
const paymentSelect = "id, code, customer_id, payment_date, payment_method, bank_account_id, amount, unapplied_amount, reference_no, note, status, idempotency_key, voided_at, voided_by, void_note, created_by, created_at, customers(id, full_name, code), payment_allocations(id, invoice_id, allocated_amount, sales_invoices(id, code, invoice_date, due_date, total_amount, outstanding_amount, status))";
const agingSelect = "customer_id, customer_code, customer_name, credit_limit, total_debt, invoice_outstanding_amount, unapplied_credit_amount, net_receivable_amount, not_due, due_1_30, due_31_60, due_61_90, due_over_90, latest_due_date";
const allowedCustomerStatuses = ["ACTIVE", "NEEDS_REVIEW", "BLOCKED", "INACTIVE"];
const allowedAgingBuckets = ["not_due", "due_1_30", "due_31_60", "due_61_90", "due_over_90"];
const allowedCustomerSorts = ["full_name", "code", "invoice_outstanding_amount", "unapplied_credit_amount", "net_receivable_amount", "overdue_amount", "credit_limit", "status"];
const allowedPaymentSorts = ["code", "payment_date", "customer_name", "payment_method", "amount", "allocated_amount", "unapplied_amount", "status", "reference_no", "created_by"];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function parsePositiveInt(value: string | undefined, fallback: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(Math.floor(parsed), max);
}

function normalizeCustomer360Params(searchParams?: Record<string, string | string[] | undefined>): Customer360WorkspaceData["params"] {
  const sort = firstParam(searchParams?.sort) ?? "full_name";
  const direction = firstParam(searchParams?.direction) === "desc" ? "desc" : "asc";
  return {
    q: firstParam(searchParams?.q)?.trim() ?? "",
    hasDebt: firstParam(searchParams?.hasDebt) ?? "",
    overdue: firstParam(searchParams?.overdue) ?? "",
    agingBucket: firstParam(searchParams?.agingBucket) ?? "",
    salespersonId: firstParam(searchParams?.salespersonId) ?? "",
    notDue: firstParam(searchParams?.notDue) ?? "",
    due1_30: firstParam(searchParams?.due1_30) ?? "",
    due31_60: firstParam(searchParams?.due31_60) ?? "",
    due61_90: firstParam(searchParams?.due61_90) ?? "",
    dueOver90: firstParam(searchParams?.dueOver90) ?? "",
    hasAdvance: firstParam(searchParams?.hasAdvance) ?? "",
    overCredit: firstParam(searchParams?.overCredit) ?? "",
    blocked: firstParam(searchParams?.blocked) ?? "",
    status: firstParam(searchParams?.status) ?? "",
    minNetReceivable: firstParam(searchParams?.minNetReceivable) ?? "",
    maxNetReceivable: firstParam(searchParams?.maxNetReceivable) ?? "",
    lastActivityFrom: firstParam(searchParams?.lastActivityFrom) ?? "",
    lastActivityTo: firstParam(searchParams?.lastActivityTo) ?? "",
    page: firstParam(searchParams?.page) ?? "1",
    pageSize: firstParam(searchParams?.pageSize) ?? "20",
    sort: allowedCustomerSorts.includes(sort) ? sort : "full_name",
    direction,
  };
}

function normalizeInvoice(invoice: RawSalesInvoiceRow): SalesInvoiceRow {
  return {
    ...invoice,
    total_before_tax: Number(invoice.total_before_tax ?? 0),
    vat_amount: Number(invoice.vat_amount ?? 0),
    total_amount: Number(invoice.total_amount ?? 0),
    paid_amount: Number(invoice.paid_amount ?? 0),
    outstanding_amount: Number(invoice.outstanding_amount ?? 0),
    customers: normalizeRelation(invoice.customers),
    sales_invoice_items: (invoice.sales_invoice_items ?? []).map((item) => ({
      ...item,
      quantity: Number(item.quantity ?? 0),
      unit_price: Number(item.unit_price ?? 0),
      vat_rate: Number(item.vat_rate ?? 0),
      line_amount: Number(item.line_amount ?? 0),
      products: normalizeRelation(item.products),
    })),
  };
}

function normalizePayment(payment: RawCustomerPaymentRow): CustomerPaymentRow {
  const paymentAllocations = (payment.payment_allocations ?? []).map((allocation) => ({
    ...allocation,
    allocated_amount: Number(allocation.allocated_amount ?? 0),
    sales_invoices: normalizeRelation(allocation.sales_invoices)
      ? {
          ...normalizeRelation(allocation.sales_invoices)!,
          total_amount: Number(normalizeRelation(allocation.sales_invoices)?.total_amount ?? 0),
          outstanding_amount: Number(normalizeRelation(allocation.sales_invoices)?.outstanding_amount ?? 0),
        }
      : null,
  }));

  return {
    ...payment,
    amount: Number(payment.amount ?? 0),
    unapplied_amount: Number(payment.unapplied_amount ?? 0),
    allocated_amount: paymentAllocations.reduce((sum, allocation) => sum + allocation.allocated_amount, 0),
    customers: normalizeRelation(payment.customers),
    payment_allocations: paymentAllocations,
  };
}

function paymentAllocationStatus(payment: Pick<CustomerPaymentRow, "amount" | "allocated_amount" | "unapplied_amount" | "status">): CustomerPaymentAllocationStatus {
  if (payment.status === "VOID") return payment.allocated_amount > 0 ? "PARTIALLY_ALLOCATED" : "UNAPPLIED";
  if (payment.unapplied_amount <= 0.01) return "FULLY_ALLOCATED";
  if (payment.allocated_amount <= 0.01) return "UNAPPLIED";
  return "PARTIALLY_ALLOCATED";
}

function paymentMethodLabel(value: string) {
  const labels: Record<string, string> = {
    CASH: "Tiền mặt",
    BANK_TRANSFER: "Chuyển khoản",
    CARD: "Thẻ",
    OFFSET: "Cấn trừ",
    OTHER: "Khác",
  };
  return labels[value] ?? value;
}

function buildPaymentTimeline(payment: CustomerPaymentRow, ledgerEntries: CustomerPaymentLedgerEntry[]): CustomerPaymentTimelineItem[] {
  const items: CustomerPaymentTimelineItem[] = [
    { id: `${payment.id}-created`, label: "Tạo phiếu thu", date: payment.created_at, status: payment.status },
    { id: `${payment.id}-posted`, label: "Ghi nhận backend transaction", date: payment.payment_date, status: payment.status },
    ...ledgerEntries.map((entry) => ({
      id: entry.id,
      label: entry.entry_type === "PAYMENT" ? "Ghi sổ receivable ledger" : "Bút toán đảo/reverse",
      date: entry.created_at ?? entry.entry_date,
      status: entry.entry_type,
    })),
  ];
  if (payment.voided_at) {
    items.push({ id: `${payment.id}-voided`, label: payment.void_note ? `Reverse: ${payment.void_note}` : "Reverse payment", date: payment.voided_at, status: "VOID" });
  }
  return items.sort((left, right) => String(right.date ?? "").localeCompare(String(left.date ?? "")));
}

function buildPaymentWorkspaceRow(
  payment: CustomerPaymentRow,
  ledgerEntries: CustomerPaymentLedgerEntry[],
  creatorLabels: Map<string, string>,
): CustomerPaymentWorkspaceRow {
  return {
    ...payment,
    allocation_status: paymentAllocationStatus(payment),
    bank_account_label: payment.bank_account_id ? `Tài khoản ${payment.bank_account_id.slice(0, 8)}` : paymentMethodLabel(payment.payment_method),
    created_by_label: payment.created_by ? creatorLabels.get(payment.created_by) ?? payment.created_by.slice(0, 8) : "-",
    ledger_entries: ledgerEntries,
    has_evidence: null,
    timeline: buildPaymentTimeline(payment, ledgerEntries),
  };
}

function normalizePaymentParams(searchParams?: Record<string, string | string[] | undefined>): CustomerPaymentWorkspaceData["params"] {
  const sort = firstParam(searchParams?.sort) ?? "payment_date";
  const direction = firstParam(searchParams?.direction) === "asc" ? "asc" : "desc";
  return {
    q: firstParam(searchParams?.q)?.trim() ?? "",
    dateFrom: firstParam(searchParams?.dateFrom) ?? "",
    dateTo: firstParam(searchParams?.dateTo) ?? "",
    paymentMethod: firstParam(searchParams?.paymentMethod) ?? "",
    allocationStatus: firstParam(searchParams?.allocationStatus) ?? "",
    bankAccountId: firstParam(searchParams?.bankAccountId) ?? "",
    fullyAllocated: firstParam(searchParams?.fullyAllocated) ?? "",
    partiallyAllocated: firstParam(searchParams?.partiallyAllocated) ?? "",
    unapplied: firstParam(searchParams?.unapplied) ?? "",
    posted: firstParam(searchParams?.posted) ?? "",
    voided: firstParam(searchParams?.voided) ?? "",
    createdBy: firstParam(searchParams?.createdBy) ?? "",
    customerId: firstParam(searchParams?.customerId) ?? "",
    minAmount: firstParam(searchParams?.minAmount) ?? "",
    maxAmount: firstParam(searchParams?.maxAmount) ?? "",
    hasEvidence: firstParam(searchParams?.hasEvidence) ?? "",
    page: firstParam(searchParams?.page) ?? "1",
    pageSize: firstParam(searchParams?.pageSize) ?? "20",
    sort: allowedPaymentSorts.includes(sort) ? sort : "payment_date",
    direction,
  };
}

function normalizeCreditLog(log: RawCreditCheckLogRow): CreditCheckLogRow {
  return {
    ...log,
    current_debt: Number(log.current_debt ?? 0),
    new_order_amount: Number(log.new_order_amount ?? 0),
    projected_debt: Number(log.projected_debt ?? 0),
    credit_limit: Number(log.credit_limit ?? 0),
    customers: normalizeRelation(log.customers),
  };
}

function normalizeAging(row: ReceivableAgingRow): ReceivableAgingRow {
  return {
    ...row,
    credit_limit: Number(row.credit_limit ?? 0),
    total_debt: Number(row.total_debt ?? 0),
    invoice_outstanding_amount: Number(row.invoice_outstanding_amount ?? 0),
    unapplied_credit_amount: Number(row.unapplied_credit_amount ?? 0),
    net_receivable_amount: Number(row.net_receivable_amount ?? 0),
    not_due: Number(row.not_due ?? 0),
    due_1_30: Number(row.due_1_30 ?? 0),
    due_31_60: Number(row.due_31_60 ?? 0),
    due_61_90: Number(row.due_61_90 ?? 0),
    due_over_90: Number(row.due_over_90 ?? 0),
  };
}

function normalizeCustomer(customer: ReceivableCustomer): ReceivableCustomer {
  return {
    ...customer,
    credit_limit: Number(customer.credit_limit ?? 0),
    payment_term_days: Number(customer.payment_term_days ?? 0),
  };
}

function emptyMetrics(): Customer360Metrics {
  return {
    invoice_outstanding_amount: 0,
    unapplied_credit_amount: 0,
    net_receivable_amount: 0,
    overdue_amount: 0,
    not_due: 0,
    due_1_30: 0,
    due_31_60: 0,
    due_61_90: 0,
    due_over_90: 0,
    total_debt: 0,
    latest_due_date: null,
  };
}

function metricsFromAging(row: ReceivableAgingRow | undefined): Customer360Metrics {
  if (!row) return emptyMetrics();
  return {
    invoice_outstanding_amount: row.invoice_outstanding_amount,
    unapplied_credit_amount: row.unapplied_credit_amount,
    net_receivable_amount: row.net_receivable_amount,
    overdue_amount: row.due_1_30 + row.due_31_60 + row.due_61_90 + row.due_over_90,
    not_due: row.not_due,
    due_1_30: row.due_1_30,
    due_31_60: row.due_31_60,
    due_61_90: row.due_61_90,
    due_over_90: row.due_over_90,
    total_debt: row.total_debt,
    latest_due_date: row.latest_due_date,
  };
}

function customerMatchesText(customer: ReceivableCustomer, term: string, invoiceCustomerIds: Set<string>) {
  if (!term) return true;
  const normalized = term.toLocaleLowerCase("vi-VN");
  const fields = [customer.code, customer.full_name, customer.phone, customer.tax_code, customer.address, customer.customer_type]
    .filter(Boolean)
    .map((value) => String(value).toLocaleLowerCase("vi-VN"));
  return fields.some((value) => value.includes(normalized)) || invoiceCustomerIds.has(customer.id);
}

function latestDate(values: (string | null | undefined)[]) {
  return values.filter((value): value is string => Boolean(value)).sort((a, b) => b.localeCompare(a))[0] ?? null;
}

function compareValues(left: string | number, right: string | number, direction: "asc" | "desc") {
  if (typeof left === "number" && typeof right === "number") {
    return direction === "asc" ? left - right : right - left;
  }
  const result = String(left).localeCompare(String(right), "vi-VN");
  return direction === "asc" ? result : -result;
}

function buildCustomer360Rows(
  customers: ReceivableCustomer[],
  employees: ReceivableEmployee[],
  agingRows: ReceivableAgingRow[],
  creditProfiles: CustomerCreditProfileRow[],
  recentInvoices: SalesInvoiceRow[],
  recentPayments: CustomerPaymentRow[],
  recentOrders: Customer360Row["recent_sales_orders"],
  recentCreditChecks: CreditCheckLogRow[],
  lastActivityByCustomer: Map<string, string | null>,
) {
  const employeeById = new Map(employees.map((employee) => [employee.id, employee.full_name]));
  const agingByCustomer = new Map(agingRows.map((row) => [row.customer_id, row]));
  const profileByCustomer = new Map(creditProfiles.map((profile) => [profile.customer_id, profile]));
  const invoicesByCustomer = new Map<string, SalesInvoiceRow[]>();
  const paymentsByCustomer = new Map<string, CustomerPaymentRow[]>();
  const ordersByCustomer = new Map<string, Customer360Row["recent_sales_orders"]>();
  const creditChecksByCustomer = new Map<string, CreditCheckLogRow[]>();

  recentInvoices.forEach((invoice) => {
    const list = invoicesByCustomer.get(invoice.customer_id) ?? [];
    list.push(invoice);
    invoicesByCustomer.set(invoice.customer_id, list);
  });
  recentPayments.forEach((payment) => {
    const list = paymentsByCustomer.get(payment.customer_id) ?? [];
    list.push(payment);
    paymentsByCustomer.set(payment.customer_id, list);
  });
  recentOrders.forEach((order) => {
    const customerId = (order as Customer360Row["recent_sales_orders"][number] & { customer_id?: string }).customer_id;
    if (!customerId) return;
    const list = ordersByCustomer.get(customerId) ?? [];
    list.push(order);
    ordersByCustomer.set(customerId, list);
  });
  recentCreditChecks.forEach((log) => {
    const list = creditChecksByCustomer.get(log.customer_id) ?? [];
    list.push(log);
    creditChecksByCustomer.set(log.customer_id, list);
  });

  return customers.map((customer): Customer360Row => {
    const aging = metricsFromAging(agingByCustomer.get(customer.id));
    const profile = profileByCustomer.get(customer.id);
    const creditLimit = Number(profile?.credit_limit ?? customer.credit_limit ?? 0);
    const netReceivable = Number(profile?.net_receivable_amount ?? aging.net_receivable_amount ?? 0);
    const customerInvoices = invoicesByCustomer.get(customer.id) ?? [];
    const customerPayments = paymentsByCustomer.get(customer.id) ?? [];
    const customerOrders = ordersByCustomer.get(customer.id) ?? [];
    const customerCreditChecks = creditChecksByCustomer.get(customer.id) ?? [];
    const timeline: Customer360Row["timeline"] = [
      ...customerInvoices.slice(0, 3).map((invoice) => ({ id: invoice.id, label: `Hóa đơn ${invoice.code}`, date: invoice.invoice_date, status: invoice.status })),
      ...customerPayments.slice(0, 3).map((payment) => ({ id: payment.id, label: `Thanh toán ${payment.code}`, date: payment.payment_date, status: payment.status })),
      ...customerCreditChecks.slice(0, 2).map((log) => ({ id: log.id, label: "Credit check", date: log.checked_at, status: log.result })),
    ].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

    return {
      ...customer,
      ...aging,
      credit_limit: creditLimit,
      payment_term_days_effective: Number(profile?.payment_term_days ?? customer.payment_term_days ?? 0),
      blocked: Boolean(profile?.blocked ?? customer.status === "BLOCKED"),
      sales_name: employeeById.get(customer.salesperson_id ?? "") ?? null,
      available_credit: creditLimit > 0 ? creditLimit - Math.max(netReceivable, 0) : 0,
      last_activity_date: lastActivityByCustomer.get(customer.id) ?? null,
      recent_invoices: customerInvoices,
      recent_payments: customerPayments,
      recent_sales_orders: customerOrders,
      recent_credit_checks: customerCreditChecks,
      timeline,
    };
  });
}

type AccessibleReceivableBase = {
  customers: ReceivableCustomer[];
  employees: ReceivableEmployee[];
  aging: ReceivableAgingRow[];
  creditProfiles: CustomerCreditProfileRow[];
};

type ReadError = { error: string; missingMigration?: boolean };

async function getAccessibleReceivableBase(supabase: SupabaseServerClient, rbac: UserRBAC): Promise<AccessibleReceivableBase | ReadError> {
  const canViewAll = canViewAllCustomers(rbac);
  const employeeId = await getCurrentEmployeeId(supabase);

  if (!canViewAll && !employeeId) {
    return { error: "Tài khoản Sales chưa liên kết nhân viên nên không thể xác định khách hàng phụ trách." };
  }

  let customersQuery = supabase.from("customers").select(customerSelect).order("full_name");
  if (!canViewAll && employeeId) {
    customersQuery = customersQuery.eq("salesperson_id", employeeId);
  }

  const employeesQuery = canViewAll
    ? supabase.from("employees").select("id, employee_code, full_name").eq("status", "ACTIVE").order("full_name")
    : Promise.resolve({ data: [] as ReceivableEmployee[], error: null });

  const [customers, employees, aging, creditProfiles] = await Promise.all([
    customersQuery,
    employeesQuery,
    supabase.from("customer_receivable_aging").select(agingSelect),
    supabase.from("customer_credit_profiles").select("id, customer_id, credit_limit, payment_term_days, current_debt, invoice_outstanding_amount, unapplied_credit_amount, net_receivable_amount, blocked, note"),
  ]);

  const error = customers.error || employees.error || aging.error || creditProfiles.error;
  if (error) return { error: error.message, missingMigration: isSchemaError(error.message) };

  const accessibleIds = new Set(((customers.data ?? []) as ReceivableCustomer[]).map((customer) => customer.id));
  return {
    customers: ((customers.data ?? []) as ReceivableCustomer[]).map(normalizeCustomer),
    employees: (employees.data ?? []) as ReceivableEmployee[],
    aging: ((aging.data ?? []) as ReceivableAgingRow[]).map(normalizeAging).filter((row) => accessibleIds.has(row.customer_id)),
    creditProfiles: ((creditProfiles.data ?? []) as CustomerCreditProfileRow[]).map((profile) => ({
      ...profile,
      credit_limit: Number(profile.credit_limit ?? 0),
      payment_term_days: Number(profile.payment_term_days ?? 0),
      current_debt: Number(profile.current_debt ?? 0),
      invoice_outstanding_amount: Number(profile.invoice_outstanding_amount ?? 0),
      unapplied_credit_amount: Number(profile.unapplied_credit_amount ?? 0),
      net_receivable_amount: Number(profile.net_receivable_amount ?? 0),
    })).filter((profile) => accessibleIds.has(profile.customer_id)),
  };
}

async function getRecentCustomerArtifacts(supabase: SupabaseServerClient, customerIds: string[]) {
  if (customerIds.length === 0) {
    return { invoices: [] as SalesInvoiceRow[], payments: [] as CustomerPaymentRow[], orders: [] as Customer360Row["recent_sales_orders"], creditLogs: [] as CreditCheckLogRow[] };
  }

  const [invoices, payments, orders, creditLogs] = await Promise.all([
    supabase.from("sales_invoices").select(invoiceSelect).in("customer_id", customerIds).order("invoice_date", { ascending: false }).limit(customerIds.length * 5),
    supabase.from("customer_payments").select(paymentSelect).in("customer_id", customerIds).order("payment_date", { ascending: false }).limit(customerIds.length * 5),
    supabase.from("sales_orders").select("id, code, customer_id, order_date, status, total_amount").in("customer_id", customerIds).order("order_date", { ascending: false }).limit(customerIds.length * 5),
    supabase.from("credit_check_logs").select("id, customer_id, sales_order_id, sales_invoice_id, current_debt, new_order_amount, projected_debt, credit_limit, result, checked_at, note, customers(id, full_name)").in("customer_id", customerIds).order("checked_at", { ascending: false }).limit(customerIds.length * 5),
  ]);

  const error = invoices.error || payments.error || orders.error || creditLogs.error;
  if (error) throw new Error(error.message);

  return {
    invoices: ((invoices.data ?? []) as unknown as RawSalesInvoiceRow[]).map(normalizeInvoice),
    payments: ((payments.data ?? []) as unknown as RawCustomerPaymentRow[]).map(normalizePayment),
    orders: ((orders.data ?? []) as (Customer360Row["recent_sales_orders"][number] & { customer_id: string })[]).map((order) => ({
      ...order,
      total_amount: Number(order.total_amount ?? 0),
    })),
    creditLogs: ((creditLogs.data ?? []) as unknown as RawCreditCheckLogRow[]).map(normalizeCreditLog),
  };
}

async function getLastActivityMap(supabase: SupabaseServerClient, customerIds: string[]) {
  const map = new Map<string, string | null>();
  customerIds.forEach((id) => map.set(id, null));
  if (customerIds.length === 0) return map;

  const [invoiceDates, paymentDates] = await Promise.all([
    supabase.from("sales_invoices").select("customer_id, invoice_date").in("customer_id", customerIds),
    supabase.from("customer_payments").select("customer_id, payment_date").in("customer_id", customerIds),
  ]);

  const error = invoiceDates.error || paymentDates.error;
  if (error) throw new Error(error.message);

  ((invoiceDates.data ?? []) as { customer_id: string; invoice_date: string | null }[]).forEach((row) => {
    map.set(row.customer_id, latestDate([map.get(row.customer_id), row.invoice_date]));
  });
  ((paymentDates.data ?? []) as { customer_id: string; payment_date: string | null }[]).forEach((row) => {
    map.set(row.customer_id, latestDate([map.get(row.customer_id), row.payment_date]));
  });

  return map;
}

export async function getCustomer360Workspace(searchParams?: Record<string, string | string[] | undefined>) {
  const authorization = await requireReceivablesRead();
  if (!authorization.success) return { error: authorization.error };

  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const params = normalizeCustomer360Params(searchParams);
  const page = parsePositiveInt(params.page, 1, 10000);
  const pageSize = parsePositiveInt(params.pageSize, 20, 100);
  const base = await getAccessibleReceivableBase(supabase, rbac);
  if ("error" in base) return base;

  const customerIds = base.customers.map((customer) => customer.id);
  let invoiceCustomerIds = new Set<string>();
  let projectCustomerIds = new Set<string>();
  if (params.q && customerIds.length > 0) {
    const [invoiceMatches, projectMatches] = await Promise.all([
      supabase.from("sales_invoices").select("customer_id").ilike("code", `%${params.q}%`).in("customer_id", customerIds),
      supabase.from("sales_orders").select("customer_id").ilike("delivery_address", `%${params.q}%`).in("customer_id", customerIds),
    ]);
    const searchError = invoiceMatches.error || projectMatches.error;
    if (searchError) return { error: searchError.message, missingMigration: isSchemaError(searchError.message) };
    invoiceCustomerIds = new Set(((invoiceMatches.data ?? []) as { customer_id: string }[]).map((row) => row.customer_id));
    projectCustomerIds = new Set(((projectMatches.data ?? []) as { customer_id: string }[]).map((row) => row.customer_id));
  }

  let lastActivityMap: Map<string, string | null>;
  try {
    lastActivityMap = await getLastActivityMap(supabase, customerIds);
  } catch (activityError) {
    const message = activityError instanceof Error ? activityError.message : "Không thể tải ngày phát sinh gần nhất.";
    return { error: message, missingMigration: isSchemaError(message) };
  }

  const agingByCustomer = new Map(base.aging.map((row) => [row.customer_id, row]));
  const profileByCustomer = new Map(base.creditProfiles.map((profile) => [profile.customer_id, profile]));
  const overdueAmount = (row: ReceivableAgingRow | undefined) => row ? row.due_1_30 + row.due_31_60 + row.due_61_90 + row.due_over_90 : 0;

  let filtered = base.customers.filter((customer) => {
    const aging = agingByCustomer.get(customer.id);
    const profile = profileByCustomer.get(customer.id);
    const metrics = metricsFromAging(aging);
    const netReceivable = Number(profile?.net_receivable_amount ?? metrics.net_receivable_amount ?? 0);
    const creditLimit = Number(profile?.credit_limit ?? customer.credit_limit ?? 0);
    const lastActivity = lastActivityMap.get(customer.id);
    const statusFilter = params.status && allowedCustomerStatuses.includes(params.status) ? params.status : "";
    const bucket = params.agingBucket && allowedAgingBuckets.includes(params.agingBucket) ? params.agingBucket : "";

    if (!customerMatchesText(customer, params.q, invoiceCustomerIds) && !projectCustomerIds.has(customer.id)) return false;
    if (params.hasDebt === "1" && metrics.invoice_outstanding_amount <= 0) return false;
    if (params.overdue === "1" && overdueAmount(aging) <= 0) return false;
    if (bucket && Number(aging?.[bucket as keyof ReceivableAgingRow] ?? 0) <= 0) return false;
    if (params.salespersonId && customer.salesperson_id !== params.salespersonId) return false;
    if (params.notDue === "1" && metrics.not_due <= 0) return false;
    if (params.due1_30 === "1" && metrics.due_1_30 <= 0) return false;
    if (params.due31_60 === "1" && metrics.due_31_60 <= 0) return false;
    if (params.due61_90 === "1" && metrics.due_61_90 <= 0) return false;
    if (params.dueOver90 === "1" && metrics.due_over_90 <= 0) return false;
    if (params.hasAdvance === "1" && metrics.unapplied_credit_amount <= 0) return false;
    if (params.overCredit === "1" && !(creditLimit > 0 && netReceivable > creditLimit)) return false;
    if (params.blocked === "1" && !Boolean(profile?.blocked ?? customer.status === "BLOCKED")) return false;
    if (statusFilter && customer.status !== statusFilter) return false;
    if (params.minNetReceivable && Number.isFinite(Number(params.minNetReceivable)) && netReceivable < Number(params.minNetReceivable)) return false;
    if (params.maxNetReceivable && Number.isFinite(Number(params.maxNetReceivable)) && netReceivable > Number(params.maxNetReceivable)) return false;
    if (params.lastActivityFrom && (!lastActivity || lastActivity < params.lastActivityFrom)) return false;
    if (params.lastActivityTo && (!lastActivity || lastActivity > params.lastActivityTo)) return false;
    return true;
  });

  filtered = filtered.sort((left, right) => {
    const leftAging = metricsFromAging(agingByCustomer.get(left.id));
    const rightAging = metricsFromAging(agingByCustomer.get(right.id));
    const leftProfile = profileByCustomer.get(left.id);
    const rightProfile = profileByCustomer.get(right.id);
    const sortValue = (customer: ReceivableCustomer, aging: Customer360Metrics, profile: CustomerCreditProfileRow | undefined): string | number => {
      if (params.sort === "invoice_outstanding_amount") return profile?.invoice_outstanding_amount ?? aging.invoice_outstanding_amount;
      if (params.sort === "unapplied_credit_amount") return profile?.unapplied_credit_amount ?? aging.unapplied_credit_amount;
      if (params.sort === "net_receivable_amount") return profile?.net_receivable_amount ?? aging.net_receivable_amount;
      if (params.sort === "overdue_amount") return aging.overdue_amount;
      if (params.sort === "credit_limit") return profile?.credit_limit ?? customer.credit_limit;
      if (params.sort === "status") return customer.status;
      if (params.sort === "code") return customer.code ?? "";
      return customer.full_name;
    };
    return compareValues(sortValue(left, leftAging, leftProfile), sortValue(right, rightAging, rightProfile), params.direction === "desc" ? "desc" : "asc");
  });

  const summary = base.aging.reduce((acc, row) => {
    acc.invoice_outstanding_amount += row.invoice_outstanding_amount;
    acc.unapplied_credit_amount += row.unapplied_credit_amount;
    acc.net_receivable_amount += row.net_receivable_amount;
    acc.overdue_amount += overdueAmount(row);
    return acc;
  }, { invoice_outstanding_amount: 0, unapplied_credit_amount: 0, net_receivable_amount: 0, overdue_amount: 0, over_credit_count: 0 });
  summary.over_credit_count = base.creditProfiles.filter((profile) => profile.credit_limit > 0 && profile.net_receivable_amount > profile.credit_limit).length;

  const pageCustomers = filtered.slice((page - 1) * pageSize, page * pageSize);
  let artifacts: Awaited<ReturnType<typeof getRecentCustomerArtifacts>>;
  try {
    artifacts = await getRecentCustomerArtifacts(supabase, pageCustomers.map((customer) => customer.id));
  } catch (artifactError) {
    const message = artifactError instanceof Error ? artifactError.message : "Không thể tải dữ liệu Customer 360.";
    return { error: message, missingMigration: isSchemaError(message) };
  }

  const rows = buildCustomer360Rows(
    pageCustomers,
    base.employees,
    base.aging,
    base.creditProfiles,
    artifacts.invoices,
    artifacts.payments,
    artifacts.orders,
    artifacts.creditLogs,
    lastActivityMap,
  );

  return {
    customers: rows,
    employees: base.employees,
    summary,
    total: filtered.length,
    page,
    pageSize,
    params,
    capabilities: {
      canWrite: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
      canCreateCustomer: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "SALES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
      canApprove: hasPermission(rbac, "RECEIVABLES", "APPROVE"),
      canViewSensitive: hasPermission(rbac, "RECEIVABLES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ") || hasPermission(rbac, "SALES", "READ"),
    },
  };
}

export async function getCustomer360Detail(customerId: string) {
  const authorization = await requireReceivablesRead();
  if (!authorization.success) return { error: authorization.error };

  const parsed = uuid.safeParse(customerId);
  if (!parsed.success) return { error: "Khách hàng không hợp lệ." };

  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const base = await getAccessibleReceivableBase(supabase, rbac);
  if ("error" in base) return base;

  const customer = base.customers.find((item) => item.id === parsed.data);
  if (!customer) return { error: "Không tìm thấy khách hàng hoặc bạn không có quyền xem khách hàng này." };

  let artifacts: Awaited<ReturnType<typeof getRecentCustomerArtifacts>>;
  let lastActivityMap: Map<string, string | null>;
  try {
    [artifacts, lastActivityMap] = await Promise.all([
      getRecentCustomerArtifacts(supabase, [parsed.data]),
      getLastActivityMap(supabase, [parsed.data]),
    ]);
  } catch (detailError) {
    const message = detailError instanceof Error ? detailError.message : "Không thể tải dữ liệu chi tiết khách hàng.";
    return { error: message, missingMigration: isSchemaError(message) };
  }

  const ledgerEntries = await supabase
    .from("customer_ledger_entries")
    .select("id, entry_type, debit_amount, credit_amount, entry_date, note, sales_invoice_id, payment_id")
    .eq("customer_id", parsed.data)
    .order("entry_date", { ascending: false })
    .limit(100);

  if (ledgerEntries.error) return { error: ledgerEntries.error.message, missingMigration: isSchemaError(ledgerEntries.error.message) };

  const row = buildCustomer360Rows(
    [customer],
    base.employees,
    base.aging,
    base.creditProfiles,
    artifacts.invoices,
    artifacts.payments,
    artifacts.orders,
    artifacts.creditLogs,
    lastActivityMap,
  )[0];

  return {
    customer: row,
    invoices: artifacts.invoices,
    payments: artifacts.payments,
    creditLogs: artifacts.creditLogs,
    ledgerEntries: ((ledgerEntries.data ?? []) as Customer360DetailData["ledgerEntries"]).map((entry) => ({
      ...entry,
      debit_amount: Number(entry.debit_amount ?? 0),
      credit_amount: Number(entry.credit_amount ?? 0),
    })),
  };
}

export async function getReceivableCustomerFormOptions() {
  const authorization = await requireCustomerWrite();
  if (!authorization.success) return { error: authorization.error };

  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const canViewAll = canViewAllCustomers(rbac);
  const employeeId = await getCurrentEmployeeId(supabase);

  if (!canViewAll && !employeeId) {
    return { error: "Tài khoản Sales chưa liên kết nhân viên nên không thể tạo khách hàng phụ trách." };
  }

  const employees = canViewAll
    ? await supabase.from("employees").select("id, employee_code, full_name").eq("status", "ACTIVE").order("full_name")
    : { data: [] as ReceivableEmployee[], error: null };

  if (employees.error) return { error: employees.error.message, missingMigration: isSchemaError(employees.error.message) };

  return {
    employees: (employees.data ?? []) as ReceivableEmployee[],
    capabilities: {
      canWrite: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "SALES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
    },
  };
}

function paymentMatchesText(payment: CustomerPaymentWorkspaceRow, term: string) {
  if (!term) return true;
  const normalized = term.toLowerCase();
  const invoiceCodes = payment.payment_allocations.map((allocation) => allocation.sales_invoices?.code ?? "").join(" ");
  return [
    payment.code,
    payment.customers?.full_name,
    payment.customers?.code,
    payment.reference_no,
    payment.note,
    invoiceCodes,
  ].some((value) => String(value ?? "").toLowerCase().includes(normalized));
}

function paymentSortValue(payment: CustomerPaymentWorkspaceRow, sort: string): string | number {
  if (sort === "code") return payment.code;
  if (sort === "customer_name") return payment.customers?.full_name ?? "";
  if (sort === "payment_method") return payment.payment_method;
  if (sort === "amount") return payment.amount;
  if (sort === "allocated_amount") return payment.allocated_amount;
  if (sort === "unapplied_amount") return payment.unapplied_amount;
  if (sort === "status") return payment.status;
  if (sort === "reference_no") return payment.reference_no ?? "";
  if (sort === "created_by") return payment.created_by_label;
  return payment.payment_date;
}

async function getPaymentRowsForWorkspace(supabase: SupabaseServerClient, customerIds: string[]) {
  if (customerIds.length === 0) return { rows: [] as CustomerPaymentWorkspaceRow[], error: null as string | null };

  const paymentsQuery = await supabase
    .from("customer_payments")
    .select(paymentSelect)
    .in("customer_id", customerIds)
    .order("payment_date", { ascending: false });

  if (paymentsQuery.error) return { rows: [], error: paymentsQuery.error.message };

  const normalizedPayments = ((paymentsQuery.data ?? []) as unknown as RawCustomerPaymentRow[]).map(normalizePayment);
  const paymentIds = normalizedPayments.map((payment) => payment.id);
  const createdByIds = [...new Set(normalizedPayments.map((payment) => payment.created_by).filter((id): id is string => Boolean(id)))];

  const [ledgerEntries, creatorProfiles] = await Promise.all([
    paymentIds.length
      ? supabase
          .from("customer_ledger_entries")
          .select("id, customer_id, sales_invoice_id, payment_id, entry_type, debit_amount, credit_amount, entry_date, note, created_at")
          .in("payment_id", paymentIds)
          .order("entry_date", { ascending: false })
      : Promise.resolve({ data: [] as CustomerPaymentLedgerEntry[], error: null }),
    createdByIds.length
      ? supabase.from("user_profiles").select("id, full_name").in("id", createdByIds)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[], error: null }),
  ]);

  const error = ledgerEntries.error || creatorProfiles.error;
  if (error) return { rows: [], error: error.message };

  const normalizedLedger = ((ledgerEntries.data ?? []) as CustomerPaymentLedgerEntry[]).map((entry) => ({
    ...entry,
    debit_amount: Number(entry.debit_amount ?? 0),
    credit_amount: Number(entry.credit_amount ?? 0),
  }));
  const ledgerByPayment = new Map<string, CustomerPaymentLedgerEntry[]>();
  normalizedLedger.forEach((entry) => {
    if (!entry.payment_id) return;
    ledgerByPayment.set(entry.payment_id, [...(ledgerByPayment.get(entry.payment_id) ?? []), entry]);
  });

  const creatorLabels = new Map(((creatorProfiles.data ?? []) as { id: string; full_name: string }[]).map((profile) => [profile.id, profile.full_name]));
  const rows = normalizedPayments.map((payment) => buildPaymentWorkspaceRow(payment, ledgerByPayment.get(payment.id) ?? [], creatorLabels));
  return { rows, error: null };
}

export async function getCustomerPaymentWorkspace(searchParams?: Record<string, string | string[] | undefined>) {
  const authorization = await requireReceivablesRead();
  if (!authorization.success) return { error: authorization.error };

  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const params = normalizePaymentParams(searchParams);
  const page = parsePositiveInt(params.page, 1, 10000);
  const pageSize = parsePositiveInt(params.pageSize, 20, 100);
  const base = await getAccessibleReceivableBase(supabase, rbac);
  if ("error" in base) return base;

  const rowsResult = await getPaymentRowsForWorkspace(supabase, base.customers.map((customer) => customer.id));
  if (rowsResult.error) return { error: rowsResult.error, missingMigration: isSchemaError(rowsResult.error) };

  let filtered = rowsResult.rows.filter((payment) => {
    if (!paymentMatchesText(payment, params.q)) return false;
    if (params.dateFrom && payment.payment_date < params.dateFrom) return false;
    if (params.dateTo && payment.payment_date > params.dateTo) return false;
    if (params.paymentMethod && payment.payment_method !== params.paymentMethod) return false;
    if (params.allocationStatus && payment.allocation_status !== params.allocationStatus) return false;
    if (params.bankAccountId && payment.bank_account_id !== params.bankAccountId) return false;
    if (params.fullyAllocated === "1" && payment.allocation_status !== "FULLY_ALLOCATED") return false;
    if (params.partiallyAllocated === "1" && payment.allocation_status !== "PARTIALLY_ALLOCATED") return false;
    if (params.unapplied === "1" && payment.allocation_status !== "UNAPPLIED") return false;
    if (params.posted === "1" && payment.status !== "POSTED") return false;
    if (params.voided === "1" && payment.status !== "VOID") return false;
    if (params.createdBy && payment.created_by !== params.createdBy) return false;
    if (params.customerId && payment.customer_id !== params.customerId) return false;
    if (params.minAmount && Number.isFinite(Number(params.minAmount)) && payment.amount < Number(params.minAmount)) return false;
    if (params.maxAmount && Number.isFinite(Number(params.maxAmount)) && payment.amount > Number(params.maxAmount)) return false;
    return true;
  });

  filtered = filtered.sort((left, right) => compareValues(paymentSortValue(left, params.sort), paymentSortValue(right, params.sort), params.direction === "asc" ? "asc" : "desc"));

  const summary = filtered.reduce((acc, payment) => {
    if (payment.status === "POSTED") {
      acc.total_received_amount += payment.amount;
      acc.total_allocated_amount += payment.allocated_amount;
      acc.total_unapplied_amount += payment.unapplied_amount;
      if (payment.unapplied_amount > 0.01) acc.needs_processing_count += 1;
    }
    if (payment.status === "VOID") acc.reversed_count += 1;
    return acc;
  }, {
    total_received_amount: 0,
    total_allocated_amount: 0,
    total_unapplied_amount: 0,
    needs_processing_count: 0,
    reversed_count: 0,
  });

  const paymentMethods = [...new Set(rowsResult.rows.map((payment) => payment.payment_method))]
    .filter(Boolean)
    .map((value) => ({ value, label: paymentMethodLabel(value) }));
  const bankAccounts = [...new Set(rowsResult.rows.map((payment) => payment.bank_account_id).filter((id): id is string => Boolean(id)))]
    .map((id) => ({ value: id, label: `Tài khoản ${id.slice(0, 8)}` }));
  const creators = [...new Map(rowsResult.rows
    .filter((payment) => Boolean(payment.created_by))
    .map((payment) => [payment.created_by as string, { value: payment.created_by as string, label: payment.created_by_label }])).values()];

  return {
    payments: filtered.slice((page - 1) * pageSize, page * pageSize),
    customers: base.customers,
    paymentMethods,
    bankAccounts,
    creators,
    summary,
    total: filtered.length,
    page,
    pageSize,
    params,
    contractWarnings: [
      "Chưa có bảng/field evidence hoặc attachment liên kết trực tiếp với customer_payments, nên filter evidence và preview chứng từ chỉ hiển thị trạng thái thiếu contract.",
      "Chưa có bảng master cash/bank account hoặc relation tên tài khoản trong contract hiện tại; UI chỉ hiển thị bank_account_id thật nếu payment có lưu.",
      "RPC record_customer_payment hiện auto FIFO allocation và chưa nhận danh sách allocation chỉnh tay từ frontend.",
      "RPC void_customer_payment cho phép p_note nullable; UI đã bắt buộc lý do reverse nhưng database chưa enforce NOT NULL.",
      "Chưa thấy RPC/index unaccent cho payment search; server action đang tìm substring theo dữ liệu truy vấn được, chưa bảo đảm tìm tiếng Việt không dấu ở cấp database.",
    ],
    capabilities: {
      canWrite: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
      canReverse: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
      canViewSensitive: hasPermission(rbac, "RECEIVABLES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ") || hasPermission(rbac, "SALES", "READ"),
    },
  };
}

export async function getCustomerPaymentDetail(paymentId: string) {
  const authorization = await requireReceivablesRead();
  if (!authorization.success) return { error: authorization.error };

  const parsed = uuid.safeParse(paymentId);
  if (!parsed.success) return { error: "Phiếu thu không hợp lệ." };

  const workspace = await getCustomerPaymentWorkspace({});
  if ("error" in workspace) return workspace;

  const payment = workspace.payments.find((item) => item.id === parsed.data)
    ?? (await (async () => {
      const supabase = await createClient();
      const rbac = await getUserRBAC();
      const base = await getAccessibleReceivableBase(supabase, rbac);
      if ("error" in base) return null;
      const rowsResult = await getPaymentRowsForWorkspace(supabase, base.customers.map((customer) => customer.id));
      return rowsResult.rows.find((item) => item.id === parsed.data) ?? null;
    })());

  if (!payment) return { error: "Không tìm thấy phiếu thu hoặc bạn không có quyền xem." };

  const supabase = await createClient();
  const openInvoices = await supabase
    .from("sales_invoices")
    .select("id, code, customer_id, invoice_date, due_date, total_amount, outstanding_amount, status")
    .eq("customer_id", payment.customer_id)
    .in("status", ["POSTED", "PARTIALLY_PAID", "OVERDUE"])
    .gt("outstanding_amount", 0)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("invoice_date", { ascending: true });

  if (openInvoices.error) return { error: openInvoices.error.message, missingMigration: isSchemaError(openInvoices.error.message) };

  return {
    payment,
    openInvoices: ((openInvoices.data ?? []) as CustomerPaymentFormInvoice[]).map((invoice) => ({
      ...invoice,
      total_amount: Number(invoice.total_amount ?? 0),
      outstanding_amount: Number(invoice.outstanding_amount ?? 0),
    })),
    contractWarnings: workspace.contractWarnings,
    capabilities: workspace.capabilities,
  };
}

export async function getReceivablePaymentFormOptions() {
  const authorization = await requireReceivablesWrite();
  if (!authorization.success) return { error: authorization.error };

  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const base = await getAccessibleReceivableBase(supabase, rbac);
  if ("error" in base) return base;
  const customerIds = base.customers.map((customer) => customer.id);
  const openInvoices = customerIds.length
    ? await supabase
        .from("sales_invoices")
        .select("id, code, customer_id, invoice_date, due_date, total_amount, outstanding_amount, status")
        .in("customer_id", customerIds)
        .in("status", ["POSTED", "PARTIALLY_PAID", "OVERDUE"])
        .gt("outstanding_amount", 0)
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("invoice_date", { ascending: true })
    : { data: [] as CustomerPaymentFormInvoice[], error: null };

  if (openInvoices.error) return { error: openInvoices.error.message, missingMigration: isSchemaError(openInvoices.error.message) };

  return {
    customers: base.customers,
    openInvoices: ((openInvoices.data ?? []) as CustomerPaymentFormInvoice[]).map((invoice) => ({
      ...invoice,
      total_amount: Number(invoice.total_amount ?? 0),
      outstanding_amount: Number(invoice.outstanding_amount ?? 0),
    })),
    paymentMethods: ["CASH", "BANK_TRANSFER", "CARD", "OFFSET", "OTHER"].map((value) => ({ value, label: paymentMethodLabel(value) })),
    contractWarnings: [
      "Backend hiện auto FIFO allocation qua record_customer_payment; frontend chỉ preview FIFO, chưa submit allocation chỉnh tay.",
      "customer_payments có bank_account_id nhưng form RPC hiện chưa nhận bank_account_id.",
      "Chưa có evidence/attachment contract cho payment trong schema hiện tại.",
      "Chưa thấy RPC/index unaccent cho payment search không dấu.",
    ],
    capabilities: {
      canWrite: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
    },
  };
}

export async function getReceivablesOverview() {
  const authorization = await requireReceivablesRead();
  if (!authorization.success) return { error: authorization.error };

  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const canViewAll = canViewAllCustomers(rbac);
  const employeeId = await getCurrentEmployeeId(supabase);

  if (!canViewAll && !employeeId) {
    return { error: "Tài khoản Sales chưa liên kết nhân viên nên không thể xác định khách hàng phụ trách." };
  }

  let customersQuery = supabase
    .from("customers")
    .select("id, code, full_name, phone, tax_code, customer_type, address, credit_limit, payment_term_days, salesperson_id, status")
    .order("full_name");

  if (!canViewAll && employeeId) {
    customersQuery = customersQuery.eq("salesperson_id", employeeId);
  }

  const employeesQuery = canViewAll
    ? supabase
      .from("employees")
      .select("id, employee_code, full_name")
      .eq("status", "ACTIVE")
      .order("full_name")
    : Promise.resolve({ data: [] as ReceivableEmployee[], error: null });

  const [customers, products, employees] = await Promise.all([
    customersQuery,
    supabase
      .from("products")
      .select("id, name, unit, retail_price")
      .eq("is_active", true)
      .order("name"),
    employeesQuery,
  ]);

  const baseError = customers.error || products.error || employees.error;
  if (baseError) return { error: baseError.message, missingMigration: isSchemaError(baseError.message) };

  const customerIds = ((customers.data ?? []) as Pick<ReceivableCustomer, "id">[]).map((customer) => customer.id);

  let invoicesQuery = supabase
    .from("sales_invoices")
    .select("id, code, customer_id, vat_invoice_id, invoice_date, due_date, total_before_tax, vat_amount, total_amount, paid_amount, outstanding_amount, status, customers(id, full_name, code, phone), sales_invoice_items(id, sales_invoice_id, product_id, quantity, uom_id, unit_price, vat_rate, line_amount, products(id, name, unit))")
    .order("invoice_date", { ascending: false })
    .limit(150);
  let paymentsQuery = supabase
    .from("customer_payments")
    .select("id, code, customer_id, payment_date, payment_method, amount, unapplied_amount, reference_no, note, status, customers(id, full_name, code), payment_allocations(id, invoice_id, allocated_amount, sales_invoices(id, code))")
    .order("payment_date", { ascending: false })
    .limit(150);
  let creditProfilesQuery = supabase
    .from("customer_credit_profiles")
    .select("id, customer_id, credit_limit, payment_term_days, current_debt, invoice_outstanding_amount, unapplied_credit_amount, net_receivable_amount, blocked, note");
  let agingQuery = supabase
    .from("customer_receivable_aging")
    .select("customer_id, customer_code, customer_name, credit_limit, total_debt, invoice_outstanding_amount, unapplied_credit_amount, net_receivable_amount, not_due, due_1_30, due_31_60, due_61_90, due_over_90, latest_due_date")
    .order("total_debt", { ascending: false });
  let creditLogsQuery = supabase
    .from("credit_check_logs")
    .select("id, customer_id, sales_invoice_id, current_debt, new_order_amount, projected_debt, credit_limit, result, checked_at, note, customers(id, full_name)")
    .order("checked_at", { ascending: false })
    .limit(80);

  if (!canViewAll) {
    if (customerIds.length) {
      invoicesQuery = invoicesQuery.in("customer_id", customerIds);
      paymentsQuery = paymentsQuery.in("customer_id", customerIds);
      creditProfilesQuery = creditProfilesQuery.in("customer_id", customerIds);
      agingQuery = agingQuery.in("customer_id", customerIds);
      creditLogsQuery = creditLogsQuery.in("customer_id", customerIds);
    } else {
      const noRows = "00000000-0000-0000-0000-000000000000";
      invoicesQuery = invoicesQuery.eq("customer_id", noRows);
      paymentsQuery = paymentsQuery.eq("customer_id", noRows);
      creditProfilesQuery = creditProfilesQuery.eq("customer_id", noRows);
      agingQuery = agingQuery.eq("customer_id", noRows);
      creditLogsQuery = creditLogsQuery.eq("customer_id", noRows);
    }
  }

  const [invoices, payments, creditProfiles, aging, creditLogs] = await Promise.all([
    invoicesQuery,
    paymentsQuery,
    creditProfilesQuery,
    agingQuery,
    creditLogsQuery,
  ]);

  const error = invoices.error || payments.error || creditProfiles.error || aging.error || creditLogs.error;
  if (error) return { error: error.message, missingMigration: isSchemaError(error.message) };

  const normalizedInvoices = ((invoices.data ?? []) as unknown as RawSalesInvoiceRow[]).map((invoice) => ({
    ...invoice,
    total_before_tax: Number(invoice.total_before_tax ?? 0),
    vat_amount: Number(invoice.vat_amount ?? 0),
    total_amount: Number(invoice.total_amount ?? 0),
    paid_amount: Number(invoice.paid_amount ?? 0),
    outstanding_amount: Number(invoice.outstanding_amount ?? 0),
    customers: normalizeRelation(invoice.customers),
    sales_invoice_items: (invoice.sales_invoice_items ?? []).map((item) => ({
      ...item,
      quantity: Number(item.quantity ?? 0),
      unit_price: Number(item.unit_price ?? 0),
      vat_rate: Number(item.vat_rate ?? 0),
      line_amount: Number(item.line_amount ?? 0),
      products: normalizeRelation(item.products),
    })),
  })) as SalesInvoiceRow[];

  const normalizedPayments = ((payments.data ?? []) as unknown as RawCustomerPaymentRow[]).map((payment) => ({
    ...payment,
    amount: Number(payment.amount ?? 0),
    unapplied_amount: Number(payment.unapplied_amount ?? 0),
    allocated_amount: (payment.payment_allocations ?? []).reduce((sum, allocation) => sum + Number(allocation.allocated_amount ?? 0), 0),
    customers: normalizeRelation(payment.customers),
    payment_allocations: (payment.payment_allocations ?? []).map((allocation) => ({
      ...allocation,
      allocated_amount: Number(allocation.allocated_amount ?? 0),
      sales_invoices: normalizeRelation(allocation.sales_invoices),
    })),
  })) as CustomerPaymentRow[];

  const normalizedCreditLogs = ((creditLogs.data ?? []) as unknown as RawCreditCheckLogRow[]).map((log) => ({
    ...log,
    current_debt: Number(log.current_debt ?? 0),
    new_order_amount: Number(log.new_order_amount ?? 0),
    projected_debt: Number(log.projected_debt ?? 0),
    credit_limit: Number(log.credit_limit ?? 0),
    customers: normalizeRelation(log.customers),
  })) as CreditCheckLogRow[];

  return {
    customers: ((customers.data ?? []) as ReceivableCustomer[]).map((customer) => ({
      ...customer,
      credit_limit: Number(customer.credit_limit ?? 0),
      payment_term_days: Number(customer.payment_term_days ?? 0),
    })),
    products: ((products.data ?? []) as ReceivableProduct[]).map((product) => ({
      ...product,
      retail_price: Number(product.retail_price ?? 0),
    })),
    employees: (employees.data ?? []) as ReceivableEmployee[],
    invoices: normalizedInvoices,
    payments: normalizedPayments,
    creditProfiles: ((creditProfiles.data ?? []) as CustomerCreditProfileRow[]).map((profile) => ({
      ...profile,
      credit_limit: Number(profile.credit_limit ?? 0),
      payment_term_days: Number(profile.payment_term_days ?? 0),
      current_debt: Number(profile.current_debt ?? 0),
      invoice_outstanding_amount: Number(profile.invoice_outstanding_amount ?? 0),
      unapplied_credit_amount: Number(profile.unapplied_credit_amount ?? 0),
      net_receivable_amount: Number(profile.net_receivable_amount ?? 0),
    })),
    aging: ((aging.data ?? []) as ReceivableAgingRow[]).map((row) => ({
      ...row,
      credit_limit: Number(row.credit_limit ?? 0),
      total_debt: Number(row.total_debt ?? 0),
      invoice_outstanding_amount: Number(row.invoice_outstanding_amount ?? 0),
      unapplied_credit_amount: Number(row.unapplied_credit_amount ?? 0),
      net_receivable_amount: Number(row.net_receivable_amount ?? 0),
      not_due: Number(row.not_due ?? 0),
      due_1_30: Number(row.due_1_30 ?? 0),
      due_31_60: Number(row.due_31_60 ?? 0),
      due_61_90: Number(row.due_61_90 ?? 0),
      due_over_90: Number(row.due_over_90 ?? 0),
    })),
    creditLogs: normalizedCreditLogs,
  };
}

export async function createReceivableCustomer(input: z.infer<typeof customerSchema>): Promise<Result> {
  const authorization = await requireCustomerWrite();
  if (!authorization.success) return authorization;

  const parsed = customerSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const rbac = await getUserRBAC();
  const canAssignFreely = canViewAllCustomers(rbac);
  const employeeId = await getCurrentEmployeeId(supabase);
  const assignedSalespersonId = canAssignFreely ? clean(parsed.data.salespersonId) : employeeId;

  if (!canAssignFreely && !employeeId) {
    return { success: false, error: "Tài khoản Sales chưa liên kết nhân viên nên không thể tạo khách hàng phụ trách." };
  }

  const { data: customer, error } = await supabase
    .from("customers")
    .insert({
      code: clean(parsed.data.code) ?? documentCode("CUS"),
      full_name: parsed.data.fullName,
      phone: clean(parsed.data.phone),
      tax_code: clean(parsed.data.taxCode),
      address: clean(parsed.data.address),
      customer_type: parsed.data.customerType,
      debt_limit: parsed.data.creditLimit,
      credit_limit: parsed.data.creditLimit,
      payment_term_days: parsed.data.paymentTermDays,
      salesperson_id: assignedSalespersonId,
      status: parsed.data.status,
    })
    .select("id")
    .single();

  if (error || !customer) return { success: false, error: error?.message ?? "Không thể tạo khách hàng." };

  await supabase.rpc("ensure_customer_credit_profile", { p_customer_id: customer.id });

  refresh();
  return { success: true };
}

export async function assignCustomerSalesperson(input: z.infer<typeof salespersonAssignmentSchema>): Promise<Result> {
  const authorization = await requireCustomerScopeManagement();
  if (!authorization.success) return authorization;

  const parsed = salespersonAssignmentSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .update({ salesperson_id: clean(parsed.data.salespersonId) })
    .eq("id", parsed.data.customerId);

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function createSalesInvoice(input: z.infer<typeof salesInvoiceSchema>): Promise<Result> {
  const authorization = await requireReceivablesWrite();
  if (!authorization.success) return authorization;

  const parsed = salesInvoiceSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  return { success: false, error: "Hóa đơn bán hàng phải tạo từ phiếu giao đã xuất kho trong module Bán hàng & kho." };
}

export async function postSalesInvoice(invoiceId: string): Promise<Result> {
  const authorization = await requireReceivablesWrite();
  if (!authorization.success) return authorization;

  const parsed = uuid.safeParse(invoiceId);
  if (!parsed.success) return { success: false, error: "Hóa đơn không hợp lệ." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("post_sales_invoice", { p_invoice_id: parsed.data });
  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function recordCustomerPayment(input: z.infer<typeof paymentSchema>): Promise<Result> {
  const authorization = await requireReceivablesWrite();
  if (!authorization.success) return authorization;

  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_customer_payment", {
    p_customer_id: parsed.data.customerId,
    p_amount: parsed.data.amount,
    p_payment_date: parsed.data.paymentDate,
    p_payment_method: parsed.data.paymentMethod,
    p_reference_no: clean(parsed.data.referenceNo),
    p_note: clean(parsed.data.note),
    p_idempotency_key: clean(parsed.data.idempotencyKey),
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function applyCustomerAdvanceToInvoice(invoiceId: string): Promise<Result> {
  const authorization = await requireReceivablesWrite();
  if (!authorization.success) return authorization;

  const parsed = uuid.safeParse(invoiceId);
  if (!parsed.success) return { success: false, error: "HÃ³a Ä‘Æ¡n khÃ´ng há»£p lá»‡." };

  const supabase = await createClient();
  const { data: invoice, error: invoiceError } = await supabase
    .from("sales_invoices")
    .select("customer_id")
    .eq("id", parsed.data)
    .single();

  if (invoiceError || !invoice) return { success: false, error: invoiceError?.message ?? "KhÃ´ng tÃ¬m tháº¥y hÃ³a Ä‘Æ¡n." };

  const { error } = await supabase.rpc("apply_customer_unapplied_credit", {
    p_customer_id: invoice.customer_id,
    p_invoice_id: parsed.data,
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function voidCustomerPayment(input: string | z.infer<typeof voidPaymentSchema>): Promise<Result> {
  const authorization = await requireReceivablesWrite();
  if (!authorization.success) return authorization;

  const parsed = typeof input === "string"
    ? voidPaymentSchema.safeParse({ paymentId: input, reason: "Reverse payment" })
    : voidPaymentSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Phiáº¿u thu khÃ´ng há»£p lá»‡." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("void_customer_payment", {
    p_payment_id: parsed.data.paymentId,
    p_note: parsed.data.reason,
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function updateCustomerCreditProfile(input: z.infer<typeof creditProfileSchema>): Promise<Result> {
  const authorization = await requireReceivablesApprove();
  if (!authorization.success) return authorization;

  const parsed = creditProfileSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.from("customer_credit_profiles").upsert({
    customer_id: parsed.data.customerId,
    credit_limit: parsed.data.creditLimit,
    payment_term_days: parsed.data.paymentTermDays,
    blocked: parsed.data.blocked,
    note: clean(parsed.data.note),
  }, { onConflict: "customer_id" });

  if (error) return { success: false, error: error.message };

  await supabase.from("customers").update({
    credit_limit: parsed.data.creditLimit,
    debt_limit: parsed.data.creditLimit,
    payment_term_days: parsed.data.paymentTermDays,
    status: parsed.data.blocked ? "BLOCKED" : "ACTIVE",
  }).eq("id", parsed.data.customerId);

  refresh();
  return { success: true };
}
