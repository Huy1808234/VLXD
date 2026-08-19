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
const quantity = z.coerce.number().positive("Số lượng phải lớn hơn 0.");

const salesOrderSchema = z.object({
  code: optionalText,
  customerId: uuid,
  orderDate: z.string().trim().min(1, "Ngày đặt hàng là bắt buộc."),
  deliveryAddress: optionalText,
  items: z.array(z.object({
    productId: uuid,
    quantity,
    unitPrice: money,
    vatRate: z.coerce.number().min(0).max(20).default(10),
    discountAmount: money.default(0),
  })).min(1, "Đơn bán hàng phải có ít nhất một dòng."),
});

const confirmSchema = z.object({
  salesOrderId: uuid,
  warehouseId: uuid,
});

const deliverySchema = z.object({
  salesOrderId: uuid,
  deliveryDate: z.string().trim().min(1, "Ngày giao hàng là bắt buộc."),
  receiverName: optionalText,
});

const idSchema = z.object({ id: uuid });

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
  revalidatePath("/ban-hang");
  revalidatePath("/cong-no-khach-hang");
  revalidatePath("/hoa-don-thue");
}

function canReadSales(rbac: UserRBAC) {
  return hasPermission(rbac, "SALES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ");
}

function canReadDelivery(rbac: UserRBAC) {
  return hasPermission(rbac, "DELIVERY", "READ") || hasPermission(rbac, "INVENTORY", "READ");
}

function canViewAllCustomers(rbac: UserRBAC) {
  return rbac?.roleName === "Admin" || rbac?.roleName === "KeToan";
}

async function currentEmployeeId(supabase: SupabaseServerClient) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.from("user_profiles").select("employee_id").eq("id", user.id).maybeSingle();
  return data?.employee_id ?? null;
}

async function requireSalesRead(): Promise<Result> {
  const rbac = await getUserRBAC();
  return canReadSales(rbac) || canReadDelivery(rbac)
    ? { success: true }
    : { success: false, error: "Bạn không có quyền xem luồng bán hàng/kho." };
}

async function requireSalesWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "SALES", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền tạo hoặc xác nhận đơn bán hàng." };
}

async function requireDeliveryWrite(): Promise<Result> {
  const rbac = await getUserRBAC();
  return hasPermission(rbac, "DELIVERY", "WRITE") || hasPermission(rbac, "INVENTORY", "WRITE") || hasPermission(rbac, "SALES", "WRITE")
    ? { success: true }
    : { success: false, error: "Bạn không có quyền tạo hoặc ghi sổ giao hàng." };
}

export type SalesCustomer = {
  id: string;
  code: string | null;
  full_name: string;
  phone: string | null;
  credit_limit?: number | null;
  debt_limit?: number | null;
};

export type SalesProduct = {
  id: string;
  name: string;
  unit: string;
  retail_price: number;
  vat_rate: number;
};

export type SalesWarehouse = {
  id: string;
  name: string;
};

export type SalesEmployee = {
  id: string;
  employee_code: string;
  full_name: string;
  department: string | null;
};

export type StockAvailabilityRow = {
  warehouse_id: string;
  warehouse_name: string;
  product_id: string;
  product_name: string;
  unit: string;
  quantity_on_hand: number;
  reserved_qty: number;
  available_qty: number;
};

export type SalesOrderRow = {
  id: string;
  code: string;
  customer_id: string;
  project_id?: string | null;
  order_date: string;
  delivery_address: string | null;
  salesperson_id?: string | null;
  reserved_warehouse_id: string | null;
  status: string;
  total_before_tax: number;
  vat_amount: number;
  total_amount: number;
  customers: { id: string; full_name: string; code: string | null; phone: string | null; credit_limit?: number | null; debt_limit?: number | null } | null;
  warehouses: { id: string; name: string } | null;
  employees?: { id: string; employee_code: string; full_name: string } | null;
  sales_order_items: {
    id: string;
    product_id: string;
    quantity: number;
    unit_price: number;
    vat_rate: number;
    discount_amount: number;
    line_amount: number;
    delivered_qty: number;
    products: { id: string; name: string; unit: string; sku?: string | null } | null;
  }[];
};

type RawSalesOrderRow = Omit<SalesOrderRow, "customers" | "warehouses" | "employees" | "sales_order_items"> & {
  customers: Relation<{ id: string; full_name: string; code: string | null; phone: string | null; credit_limit?: number | null; debt_limit?: number | null }>;
  warehouses: Relation<{ id: string; name: string }>;
  employees?: Relation<{ id: string; employee_code: string; full_name: string }>;
  sales_order_items: (Omit<SalesOrderRow["sales_order_items"][number], "products"> & {
    products: Relation<{ id: string; name: string; unit: string; sku?: string | null }>;
  })[] | null;
};

export type ReservationRow = {
  id: string;
  sales_order_id: string;
  sales_order_item_id: string;
  warehouse_id: string;
  product_id: string;
  batch_no: string;
  expiry_date: string;
  reserved_qty: number;
  fulfilled_qty: number;
  status: string;
  products: { id: string; name: string; unit: string } | null;
  warehouses: { id: string; name: string } | null;
  sales_orders: { id: string; code: string } | null;
};

type RawReservationRow = Omit<ReservationRow, "products" | "warehouses" | "sales_orders"> & {
  products: Relation<{ id: string; name: string; unit: string }>;
  warehouses: Relation<{ id: string; name: string }>;
  sales_orders: Relation<{ id: string; code: string }>;
};

export type DeliveryOrderRow = {
  id: string;
  code: string;
  sales_order_id: string;
  warehouse_id: string;
  delivery_date: string;
  receiver_name: string | null;
  status: string;
  posted_at: string | null;
  warehouses: { id: string; name: string } | null;
  sales_orders: { id: string; code: string; customers: { full_name: string } | null } | null;
  delivery_order_items: {
    id: string;
    product_id: string;
    batch_no: string;
    expiry_date: string;
    planned_qty: number;
    delivered_qty: number;
    products: { id: string; name: string; unit: string } | null;
  }[];
};

type RawDeliveryOrderRow = Omit<DeliveryOrderRow, "warehouses" | "sales_orders" | "delivery_order_items"> & {
  warehouses: Relation<{ id: string; name: string }>;
  sales_orders: Relation<{ id: string; code: string; customers: Relation<{ full_name: string }> }>;
  delivery_order_items: (Omit<DeliveryOrderRow["delivery_order_items"][number], "products"> & {
    products: Relation<{ id: string; name: string; unit: string }>;
  })[] | null;
};

export type WorkflowInvoiceRow = {
  id: string;
  code: string;
  customer_id: string;
  sales_order_id: string | null;
  delivery_order_id: string | null;
  invoice_date: string;
  total_amount: number;
  outstanding_amount: number;
  status: string;
  vat_invoice_id: string | null;
  customers: { full_name: string } | null;
};

type RawWorkflowInvoiceRow = Omit<WorkflowInvoiceRow, "customers"> & {
  customers: Relation<{ full_name: string }>;
};

export type SalesOrderCreditSnapshot = {
  current_debt: number;
  new_order_amount: number;
  projected_debt: number;
  credit_limit: number;
  result: string;
  checked_at: string;
  note: string | null;
};

export type SalesOrderCreditProfile = {
  credit_limit: number;
  current_debt: number;
  blocked: boolean;
};

export type SalesOrderDeliverySnapshot = {
  id: string;
  code: string;
  delivery_date: string;
  status: string;
  posted_at: string | null;
};

export type SalesOrderWorkspaceRow = SalesOrderRow & {
  credit_check: SalesOrderCreditSnapshot | null;
  credit_profile: SalesOrderCreditProfile | null;
  reservation_status: "NOT_RESERVED" | "RESERVED" | "PARTIALLY_FULFILLED" | "FULFILLED";
  delivery_status: "NOT_DELIVERED" | "PARTIALLY_DELIVERED" | "DELIVERED";
  latest_delivery: SalesOrderDeliverySnapshot | null;
  timeline: { id: string; label: string; date: string | null; status: string }[];
};

export type SalesOrderWorkspaceParams = {
  q?: string;
  status?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  salespersonId?: string;
  warehouseId?: string;
  expectedDeliveryFrom?: string;
  expectedDeliveryTo?: string;
  deliveryStatus?: string;
  reservationStatus?: string;
  creditResult?: string;
  customerId?: string;
  minAmount?: string;
  maxAmount?: string;
  page?: string;
  pageSize?: string;
  sort?: string;
  direction?: string;
};

export type SalesOrderWorkspaceData = {
  customers: SalesCustomer[];
  warehouses: SalesWarehouse[];
  employees: SalesEmployee[];
  orders: SalesOrderWorkspaceRow[];
  summary: Record<"DRAFT" | "CONFIRMED" | "PARTIALLY_DELIVERED" | "DELIVERED" | "CANCELLED", number>;
  total: number;
  page: number;
  pageSize: number;
  params: Required<Pick<SalesOrderWorkspaceParams, "q" | "sort" | "direction">> & SalesOrderWorkspaceParams;
  capabilities: {
    canWriteSales: boolean;
    canWriteDelivery: boolean;
    canViewPrices: boolean;
  };
};

const salesOrderSelect = "id, code, customer_id, project_id, order_date, delivery_address, salesperson_id, reserved_warehouse_id, status, total_before_tax, vat_amount, total_amount, customers(id, full_name, code, phone, credit_limit, debt_limit), warehouses:reserved_warehouse_id(id, name), employees:salesperson_id(id, employee_code, full_name), sales_order_items(id, product_id, quantity, unit_price, vat_rate, discount_amount, line_amount, delivered_qty, products(id, name, unit, sku))";

const allowedOrderStatuses = ["DRAFT", "CONFIRMED", "PARTIALLY_DELIVERED", "DELIVERED", "CANCELLED"];
const allowedCreditResults = ["PASS", "WARNING", "BLOCKED", "APPROVED_OVERRIDE"];
const allowedDeliveryStatuses = ["NOT_DELIVERED", "PARTIALLY_DELIVERED", "DELIVERED"];
const allowedReservationStatuses = ["NOT_RESERVED", "RESERVED", "PARTIALLY_FULFILLED", "FULFILLED"];
const allowedSorts = ["order_date", "code", "total_amount", "status"];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function splitParam(value: string | undefined) {
  return (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
}

function parsePositiveInt(value: string | undefined, fallback: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(Math.floor(parsed), max);
}

function normalizeWorkspaceParams(searchParams?: Record<string, string | string[] | undefined>): SalesOrderWorkspaceData["params"] {
  const q = firstParam(searchParams?.q)?.trim() ?? "";
  const sort = firstParam(searchParams?.sort) ?? "order_date";
  const direction = firstParam(searchParams?.direction) === "asc" ? "asc" : "desc";

  return {
    q,
    status: firstParam(searchParams?.status) ?? "",
    orderDateFrom: firstParam(searchParams?.orderDateFrom) ?? "",
    orderDateTo: firstParam(searchParams?.orderDateTo) ?? "",
    salespersonId: firstParam(searchParams?.salespersonId) ?? "",
    warehouseId: firstParam(searchParams?.warehouseId) ?? "",
    expectedDeliveryFrom: firstParam(searchParams?.expectedDeliveryFrom) ?? "",
    expectedDeliveryTo: firstParam(searchParams?.expectedDeliveryTo) ?? "",
    deliveryStatus: firstParam(searchParams?.deliveryStatus) ?? "",
    reservationStatus: firstParam(searchParams?.reservationStatus) ?? "",
    creditResult: firstParam(searchParams?.creditResult) ?? "",
    customerId: firstParam(searchParams?.customerId) ?? "",
    minAmount: firstParam(searchParams?.minAmount) ?? "",
    maxAmount: firstParam(searchParams?.maxAmount) ?? "",
    page: firstParam(searchParams?.page) ?? "1",
    pageSize: firstParam(searchParams?.pageSize) ?? "20",
    sort: allowedSorts.includes(sort) ? sort : "order_date",
    direction,
  };
}

function mapSalesOrder(order: RawSalesOrderRow): SalesOrderRow {
  return {
    ...order,
    total_before_tax: Number(order.total_before_tax ?? 0),
    vat_amount: Number(order.vat_amount ?? 0),
    total_amount: Number(order.total_amount ?? 0),
    customers: normalizeRelation(order.customers),
    warehouses: normalizeRelation(order.warehouses),
    employees: normalizeRelation(order.employees),
    sales_order_items: (order.sales_order_items ?? []).map((item) => ({
      ...item,
      quantity: Number(item.quantity ?? 0),
      unit_price: Number(item.unit_price ?? 0),
      vat_rate: Number(item.vat_rate ?? 0),
      discount_amount: Number(item.discount_amount ?? 0),
      line_amount: Number(item.line_amount ?? 0),
      delivered_qty: Number(item.delivered_qty ?? 0),
      products: normalizeRelation(item.products),
    })),
  };
}

function decorateSalesOrders(
  orders: SalesOrderRow[],
  creditLogs: SalesOrderCreditSnapshotByOrder[],
  creditProfiles: SalesOrderCreditProfileByCustomer[],
  reservations: ReservationStatusSource[],
  deliveries: SalesOrderDeliverySnapshotByOrder[],
) {
  const creditByOrder = new Map<string, SalesOrderCreditSnapshot>();
  creditLogs.forEach((log) => {
    if (!creditByOrder.has(log.sales_order_id)) {
      creditByOrder.set(log.sales_order_id, {
        current_debt: Number(log.current_debt ?? 0),
        new_order_amount: Number(log.new_order_amount ?? 0),
        projected_debt: Number(log.projected_debt ?? 0),
        credit_limit: Number(log.credit_limit ?? 0),
        result: log.result,
        checked_at: log.checked_at,
        note: log.note,
      });
    }
  });

  const profileByCustomer = new Map<string, SalesOrderCreditProfile>();
  creditProfiles.forEach((profile) => {
    profileByCustomer.set(profile.customer_id, {
      credit_limit: Number(profile.credit_limit ?? 0),
      current_debt: Number(profile.current_debt ?? 0),
      blocked: Boolean(profile.blocked),
    });
  });

  const reservationsByOrder = new Map<string, ReservationStatusSource[]>();
  reservations.forEach((reservation) => {
    const existing = reservationsByOrder.get(reservation.sales_order_id) ?? [];
    existing.push(reservation);
    reservationsByOrder.set(reservation.sales_order_id, existing);
  });

  const deliveriesByOrder = new Map<string, SalesOrderDeliverySnapshotByOrder[]>();
  deliveries.forEach((delivery) => {
    const existing = deliveriesByOrder.get(delivery.sales_order_id) ?? [];
    existing.push(delivery);
    deliveriesByOrder.set(delivery.sales_order_id, existing);
  });

  return orders.map((order): SalesOrderWorkspaceRow => {
    const orderReservations = reservationsByOrder.get(order.id) ?? [];
    const orderDeliveries = deliveriesByOrder.get(order.id) ?? [];
    const orderCredit = creditByOrder.get(order.id) ?? null;
    const latestDelivery = orderDeliveries[0] ?? null;
    const reservationStatus = (() => {
      if (orderReservations.length === 0) return "NOT_RESERVED";
      if (orderReservations.every((row) => row.status === "FULFILLED")) return "FULFILLED";
      if (orderReservations.some((row) => row.status === "PARTIALLY_FULFILLED" || Number(row.fulfilled_qty ?? 0) > 0)) return "PARTIALLY_FULFILLED";
      return "RESERVED";
    })();
    const deliveryStatus = order.status === "DELIVERED"
      ? "DELIVERED"
      : order.status === "PARTIALLY_DELIVERED"
        ? "PARTIALLY_DELIVERED"
        : "NOT_DELIVERED";

    const timeline: SalesOrderWorkspaceRow["timeline"] = [
      { id: `${order.id}-created`, label: "Tạo đơn", date: order.order_date, status: order.status },
    ];
    if (orderCredit) {
      timeline.push({ id: `${order.id}-credit`, label: "Credit check", date: orderCredit.checked_at, status: orderCredit.result });
    }
    if (latestDelivery) {
      timeline.push({ id: latestDelivery.id, label: `Phiếu giao ${latestDelivery.code}`, date: latestDelivery.delivery_date, status: latestDelivery.status });
    }

    return {
      ...order,
      credit_check: orderCredit,
      credit_profile: profileByCustomer.get(order.customer_id) ?? null,
      reservation_status: reservationStatus,
      delivery_status: deliveryStatus,
      latest_delivery: latestDelivery ? {
        id: latestDelivery.id,
        code: latestDelivery.code,
        delivery_date: latestDelivery.delivery_date,
        status: latestDelivery.status,
        posted_at: latestDelivery.posted_at,
      } : null,
      timeline,
    };
  });
}

type SalesOrderCreditSnapshotByOrder = SalesOrderCreditSnapshot & { sales_order_id: string };
type SalesOrderCreditProfileByCustomer = SalesOrderCreditProfile & { customer_id: string };
type ReservationStatusSource = { sales_order_id: string; status: string; fulfilled_qty: number };
type SalesOrderDeliverySnapshotByOrder = SalesOrderDeliverySnapshot & { sales_order_id: string };

async function getSearchOrderIds(supabase: SupabaseServerClient, term: string) {
  const like = `%${term.replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const [customers, products] = await Promise.all([
    supabase.from("customers").select("id").or(`full_name.ilike.${like},phone.ilike.${like},code.ilike.${like}`),
    supabase.from("products").select("id").or(`name.ilike.${like},sku.ilike.${like}`),
  ]);

  const customerIds = ((customers.data ?? []) as { id: string }[]).map((row) => row.id);
  const productIds = ((products.data ?? []) as { id: string }[]).map((row) => row.id);
  const itemOrders = productIds.length > 0
    ? await supabase.from("sales_order_items").select("sales_order_id").in("product_id", productIds)
    : { data: [] as { sales_order_id: string }[], error: null };

  const orderIds = new Set(((itemOrders.data ?? []) as { sales_order_id: string }[]).map((row) => row.sales_order_id));
  return { like, customerIds, orderIds: Array.from(orderIds), error: customers.error || products.error || itemOrders.error };
}

async function getOrderIdsFromDeliveries(
  supabase: SupabaseServerClient,
  expectedDeliveryFrom: string | undefined,
  expectedDeliveryTo: string | undefined,
) {
  let query = supabase.from("delivery_orders").select("sales_order_id");
  if (expectedDeliveryFrom) query = query.gte("delivery_date", expectedDeliveryFrom);
  if (expectedDeliveryTo) query = query.lte("delivery_date", expectedDeliveryTo);
  const { data, error } = await query;
  return { ids: Array.from(new Set(((data ?? []) as { sales_order_id: string }[]).map((row) => row.sales_order_id))), error };
}

async function getOrderIdsFromCreditLogs(supabase: SupabaseServerClient, results: string[]) {
  const { data, error } = await supabase
    .from("credit_check_logs")
    .select("sales_order_id")
    .not("sales_order_id", "is", null)
    .in("result", results);
  return { ids: Array.from(new Set(((data ?? []) as { sales_order_id: string | null }[]).map((row) => row.sales_order_id).filter((id): id is string => Boolean(id)))), error };
}

async function getOrderIdsFromReservations(supabase: SupabaseServerClient, reservationStatus: string) {
  const { data, error } = await supabase
    .from("stock_reservations")
    .select("sales_order_id, status, fulfilled_qty");

  if (error) return { ids: [] as string[], error };

  const grouped = new Map<string, ReservationStatusSource[]>();
  ((data ?? []) as ReservationStatusSource[]).forEach((row) => {
    const current = grouped.get(row.sales_order_id) ?? [];
    current.push(row);
    grouped.set(row.sales_order_id, current);
  });

  const ids = Array.from(grouped.entries()).filter(([, rows]) => {
    if (reservationStatus === "FULFILLED") return rows.every((row) => row.status === "FULFILLED");
    if (reservationStatus === "PARTIALLY_FULFILLED") return rows.some((row) => row.status === "PARTIALLY_FULFILLED" || Number(row.fulfilled_qty ?? 0) > 0);
    if (reservationStatus === "RESERVED") return rows.some((row) => row.status === "OPEN");
    return false;
  }).map(([id]) => id);

  return { ids, error: null };
}

function intersectOrderIds(current: Set<string> | null, nextIds: string[]) {
  const next = new Set(nextIds);
  if (current === null) return next;
  return new Set(Array.from(current).filter((id) => next.has(id)));
}

async function hydrateSalesOrders(
  supabase: SupabaseServerClient,
  orders: SalesOrderRow[],
) {
  const orderIds = orders.map((order) => order.id);
  const customerIds = Array.from(new Set(orders.map((order) => order.customer_id)));

  if (orderIds.length === 0) {
    return decorateSalesOrders(orders, [], [], [], []);
  }

  const [creditLogs, creditProfiles, reservations, deliveries] = await Promise.all([
    supabase
      .from("credit_check_logs")
      .select("sales_order_id, current_debt, new_order_amount, projected_debt, credit_limit, result, checked_at, note")
      .in("sales_order_id", orderIds)
      .order("checked_at", { ascending: false }),
    customerIds.length > 0
      ? supabase
        .from("customer_credit_profiles")
        .select("customer_id, credit_limit, current_debt, blocked")
        .in("customer_id", customerIds)
      : Promise.resolve({ data: [] as SalesOrderCreditProfileByCustomer[], error: null }),
    supabase
      .from("stock_reservations")
      .select("sales_order_id, status, fulfilled_qty")
      .in("sales_order_id", orderIds),
    supabase
      .from("delivery_orders")
      .select("id, code, sales_order_id, delivery_date, status, posted_at")
      .in("sales_order_id", orderIds)
      .order("delivery_date", { ascending: false }),
  ]);

  const error = creditLogs.error || creditProfiles.error || reservations.error || deliveries.error;
  if (error) throw new Error(error.message);

  return decorateSalesOrders(
    orders,
    (creditLogs.data ?? []) as SalesOrderCreditSnapshotByOrder[],
    (creditProfiles.data ?? []) as SalesOrderCreditProfileByCustomer[],
    ((reservations.data ?? []) as ReservationStatusSource[]).map((row) => ({ ...row, fulfilled_qty: Number(row.fulfilled_qty ?? 0) })),
    (deliveries.data ?? []) as SalesOrderDeliverySnapshotByOrder[],
  );
}

export async function getSalesOrderWorkspace(searchParams?: Record<string, string | string[] | undefined>) {
  const authorization = await requireSalesRead();
  if (!authorization.success) return { error: authorization.error };

  const rbac = await getUserRBAC();
  const salesReadable = canReadSales(rbac);
  const supabase = await createClient();
  const canViewAllCustomerData = canViewAllCustomers(rbac);
  const employeeId = salesReadable && !canViewAllCustomerData ? await currentEmployeeId(supabase) : null;
  const params = normalizeWorkspaceParams(searchParams);
  const page = parsePositiveInt(params.page, 1, 10000);
  const pageSize = parsePositiveInt(params.pageSize, 20, 100);

  if (salesReadable && !canViewAllCustomerData && !employeeId) {
    return { error: "Tai khoan Sales chua lien ket nhan vien nen khong the xac dinh khach hang phu trach." };
  }

  let customersQuery = supabase.from("customers").select("id, code, full_name, phone, credit_limit, debt_limit").order("full_name");
  if (salesReadable && !canViewAllCustomerData && employeeId) {
    customersQuery = customersQuery.eq("salesperson_id", employeeId);
  }

  const [customers, warehouses, employees, summaryRows] = await Promise.all([
    customersQuery,
    supabase.from("warehouses").select("id, name").order("name"),
    supabase.from("employees").select("id, employee_code, full_name, department").eq("status", "ACTIVE").order("full_name"),
    supabase.from("sales_orders").select("status"),
  ]);

  const baseError = customers.error || warehouses.error || employees.error || summaryRows.error;
  if (baseError) return { error: baseError.message, missingMigration: isSchemaError(baseError.message) };

  let restrictedOrderIds: Set<string> | null = null;

  if (params.q) {
    const search = await getSearchOrderIds(supabase, params.q);
    if (search.error) return { error: search.error.message, missingMigration: isSchemaError(search.error.message) };
  }

  if (params.expectedDeliveryFrom || params.expectedDeliveryTo) {
    const deliveryOrderIds = await getOrderIdsFromDeliveries(supabase, params.expectedDeliveryFrom, params.expectedDeliveryTo);
    if (deliveryOrderIds.error) return { error: deliveryOrderIds.error.message, missingMigration: isSchemaError(deliveryOrderIds.error.message) };
    restrictedOrderIds = intersectOrderIds(restrictedOrderIds, deliveryOrderIds.ids);
  }

  const creditResults = splitParam(params.creditResult).filter((status) => allowedCreditResults.includes(status));
  if (creditResults.length > 0) {
    const creditOrderIds = await getOrderIdsFromCreditLogs(supabase, creditResults);
    if (creditOrderIds.error) return { error: creditOrderIds.error.message, missingMigration: isSchemaError(creditOrderIds.error.message) };
    restrictedOrderIds = intersectOrderIds(restrictedOrderIds, creditOrderIds.ids);
  }

  const reservationStatus = allowedReservationStatuses.includes(params.reservationStatus ?? "") ? params.reservationStatus : "";
  if (reservationStatus && reservationStatus !== "NOT_RESERVED") {
    const reservationOrderIds = await getOrderIdsFromReservations(supabase, reservationStatus);
    if (reservationOrderIds.error) return { error: reservationOrderIds.error.message, missingMigration: isSchemaError(reservationOrderIds.error.message) };
    restrictedOrderIds = intersectOrderIds(restrictedOrderIds, reservationOrderIds.ids);
  }

  let ordersQuery = supabase
    .from("sales_orders")
    .select(salesOrderSelect, { count: "exact" });

  if (salesReadable && !canViewAllCustomerData && employeeId) {
    ordersQuery = ordersQuery.eq("salesperson_id", employeeId);
  }

  const statuses = splitParam(params.status).filter((status) => allowedOrderStatuses.includes(status));
  if (statuses.length > 0) ordersQuery = ordersQuery.in("status", statuses);
  if (params.orderDateFrom) ordersQuery = ordersQuery.gte("order_date", params.orderDateFrom);
  if (params.orderDateTo) ordersQuery = ordersQuery.lte("order_date", params.orderDateTo);
  if (params.salespersonId) ordersQuery = ordersQuery.eq("salesperson_id", params.salespersonId);
  if (params.warehouseId) ordersQuery = ordersQuery.eq("reserved_warehouse_id", params.warehouseId);
  if (params.customerId) ordersQuery = ordersQuery.eq("customer_id", params.customerId);
  if (params.minAmount && Number.isFinite(Number(params.minAmount))) ordersQuery = ordersQuery.gte("total_amount", Number(params.minAmount));
  if (params.maxAmount && Number.isFinite(Number(params.maxAmount))) ordersQuery = ordersQuery.lte("total_amount", Number(params.maxAmount));

  const deliveryStatus = allowedDeliveryStatuses.includes(params.deliveryStatus ?? "") ? params.deliveryStatus : "";
  if (deliveryStatus === "DELIVERED") ordersQuery = ordersQuery.eq("status", "DELIVERED");
  if (deliveryStatus === "PARTIALLY_DELIVERED") ordersQuery = ordersQuery.eq("status", "PARTIALLY_DELIVERED");
  if (deliveryStatus === "NOT_DELIVERED") ordersQuery = ordersQuery.in("status", ["DRAFT", "CONFIRMED", "CANCELLED"]);
  if (reservationStatus === "NOT_RESERVED") ordersQuery = ordersQuery.eq("status", "DRAFT");

  if (params.q) {
    const search = await getSearchOrderIds(supabase, params.q);
    if (search.error) return { error: search.error.message, missingMigration: isSchemaError(search.error.message) };
    const orParts = [`code.ilike.${search.like}`, `delivery_address.ilike.${search.like}`];
    if (search.customerIds.length > 0) orParts.push(`customer_id.in.(${search.customerIds.join(",")})`);
    if (search.orderIds.length > 0) orParts.push(`id.in.(${search.orderIds.join(",")})`);
    ordersQuery = ordersQuery.or(orParts.join(","));
  }

  if (restrictedOrderIds) {
    if (restrictedOrderIds.size === 0) {
      return {
        customers: ((customers.data ?? []) as SalesCustomer[]).map((customer) => ({
          ...customer,
          credit_limit: customer.credit_limit == null ? null : Number(customer.credit_limit),
          debt_limit: customer.debt_limit == null ? null : Number(customer.debt_limit),
        })),
        warehouses: (warehouses.data ?? []) as SalesWarehouse[],
        employees: (employees.data ?? []) as SalesEmployee[],
        orders: [],
        summary: { DRAFT: 0, CONFIRMED: 0, PARTIALLY_DELIVERED: 0, DELIVERED: 0, CANCELLED: 0 },
        total: 0,
        page,
        pageSize,
        params,
        capabilities: {
          canWriteSales: hasPermission(rbac, "SALES", "WRITE"),
          canWriteDelivery: hasPermission(rbac, "DELIVERY", "WRITE") || hasPermission(rbac, "INVENTORY", "WRITE") || hasPermission(rbac, "SALES", "WRITE"),
          canViewPrices: salesReadable,
        },
      };
    }
    ordersQuery = ordersQuery.in("id", Array.from(restrictedOrderIds));
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, error, count } = await ordersQuery
    .order(params.sort, { ascending: params.direction === "asc" })
    .range(from, to);

  if (error) return { error: error.message, missingMigration: isSchemaError(error.message) };

  let decoratedOrders: SalesOrderWorkspaceRow[] = [];
  try {
    decoratedOrders = await hydrateSalesOrders(supabase, ((data ?? []) as unknown as RawSalesOrderRow[]).map(mapSalesOrder));
  } catch (hydrateError) {
    const message = hydrateError instanceof Error ? hydrateError.message : "Khong the tai du lieu lien quan cua Sales Order.";
    return { error: message, missingMigration: isSchemaError(message) };
  }

  const summary = { DRAFT: 0, CONFIRMED: 0, PARTIALLY_DELIVERED: 0, DELIVERED: 0, CANCELLED: 0 };
  ((summaryRows.data ?? []) as { status: keyof typeof summary }[]).forEach((row) => {
    if (row.status in summary) summary[row.status] += 1;
  });

  return {
    customers: ((customers.data ?? []) as SalesCustomer[]).map((customer) => ({
      ...customer,
      credit_limit: customer.credit_limit == null ? null : Number(customer.credit_limit),
      debt_limit: customer.debt_limit == null ? null : Number(customer.debt_limit),
    })),
    warehouses: (warehouses.data ?? []) as SalesWarehouse[],
    employees: (employees.data ?? []) as SalesEmployee[],
    orders: decoratedOrders,
    summary,
    total: count ?? 0,
    page,
    pageSize,
    params,
    capabilities: {
      canWriteSales: hasPermission(rbac, "SALES", "WRITE"),
      canWriteDelivery: hasPermission(rbac, "DELIVERY", "WRITE") || hasPermission(rbac, "INVENTORY", "WRITE") || hasPermission(rbac, "SALES", "WRITE"),
      canViewPrices: salesReadable,
    },
  };
}

export async function getSalesOrderFormOptions() {
  const authorization = await requireSalesWrite();
  if (!authorization.success) return { error: authorization.error };

  const rbac = await getUserRBAC();
  const supabase = await createClient();
  const canViewAllCustomerData = canViewAllCustomers(rbac);
  const employeeId = !canViewAllCustomerData ? await currentEmployeeId(supabase) : null;

  let customersQuery = supabase.from("customers").select("id, code, full_name, phone, credit_limit, debt_limit").order("full_name");
  if (!canViewAllCustomerData && employeeId) {
    customersQuery = customersQuery.eq("salesperson_id", employeeId);
  }

  const [customers, products, warehouses, availability, creditProfiles] = await Promise.all([
    customersQuery,
    supabase.from("products").select("id, name, unit, retail_price, vat_rate").eq("is_active", true).order("name"),
    supabase.from("warehouses").select("id, name").order("name"),
    supabase.from("sales_stock_availability").select("warehouse_id, warehouse_name, product_id, product_name, unit, quantity_on_hand, reserved_qty, available_qty").order("warehouse_name"),
    supabase.from("customer_credit_profiles").select("customer_id, credit_limit, current_debt, blocked"),
  ]);

  const error = customers.error || products.error || warehouses.error || availability.error || creditProfiles.error;
  if (error) return { error: error.message, missingMigration: isSchemaError(error.message) };

  return {
    customers: ((customers.data ?? []) as SalesCustomer[]).map((customer) => ({
      ...customer,
      credit_limit: customer.credit_limit == null ? null : Number(customer.credit_limit),
      debt_limit: customer.debt_limit == null ? null : Number(customer.debt_limit),
    })),
    products: ((products.data ?? []) as SalesProduct[]).map((product) => ({
      ...product,
      retail_price: Number(product.retail_price ?? 0),
      vat_rate: Number(product.vat_rate ?? 10),
    })),
    warehouses: (warehouses.data ?? []) as SalesWarehouse[],
    availability: ((availability.data ?? []) as StockAvailabilityRow[]).map((row) => ({
      ...row,
      quantity_on_hand: Number(row.quantity_on_hand ?? 0),
      reserved_qty: Number(row.reserved_qty ?? 0),
      available_qty: Number(row.available_qty ?? 0),
    })),
    creditProfiles: ((creditProfiles.data ?? []) as SalesOrderCreditProfileByCustomer[]).map((profile) => ({
      ...profile,
      credit_limit: Number(profile.credit_limit ?? 0),
      current_debt: Number(profile.current_debt ?? 0),
      blocked: Boolean(profile.blocked),
    })),
    capabilities: {
      canWriteSales: hasPermission(rbac, "SALES", "WRITE"),
      canViewPrices: hasPermission(rbac, "SALES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ"),
    },
  };
}

export async function getSalesOrderDetail(id: string) {
  const authorization = await requireSalesRead();
  if (!authorization.success) return { error: authorization.error };

  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("sales_orders")
    .select(salesOrderSelect)
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (error) return { error: error.message, missingMigration: isSchemaError(error.message) };
  if (!data) return { error: "Khong tim thay Sales Order." };

  try {
    const orders = await hydrateSalesOrders(supabase, [mapSalesOrder(data as unknown as RawSalesOrderRow)]);
    return { order: orders[0] };
  } catch (hydrateError) {
    const message = hydrateError instanceof Error ? hydrateError.message : "Khong the tai chi tiet Sales Order.";
    return { error: message, missingMigration: isSchemaError(message) };
  }
}

export async function getSalesWorkflowOverview() {
  const authorization = await requireSalesRead();
  if (!authorization.success) return { error: authorization.error };

  const rbac = await getUserRBAC();
  const salesReadable = canReadSales(rbac);
  const supabase = await createClient();
  const canViewAllCustomerData = canViewAllCustomers(rbac);
  const employeeId = salesReadable && !canViewAllCustomerData ? await currentEmployeeId(supabase) : null;

  if (salesReadable && !canViewAllCustomerData && !employeeId) {
    return { error: "Tai khoan Sales chua lien ket nhan vien nen khong the xac dinh khach hang phu trach." };
  }

  let customersQuery = supabase.from("customers").select("id, code, full_name, phone").order("full_name");
  if (salesReadable && !canViewAllCustomerData && employeeId) {
    customersQuery = customersQuery.eq("salesperson_id", employeeId);
  }

  const [customers, products, warehouses, availability] = await Promise.all([
    salesReadable
      ? customersQuery
      : Promise.resolve({ data: [] as SalesCustomer[], error: null }),
    supabase.from("products").select("id, name, unit, retail_price, vat_rate").eq("is_active", true).order("name"),
    supabase.from("warehouses").select("id, name").order("name"),
    supabase.from("sales_stock_availability").select("warehouse_id, warehouse_name, product_id, product_name, unit, quantity_on_hand, reserved_qty, available_qty").order("warehouse_name"),
  ]);

  const baseError = customers.error || products.error || warehouses.error || availability.error;
  if (baseError) return { error: baseError.message, missingMigration: isSchemaError(baseError.message) };

  const [orders, reservations, deliveries, invoices] = await Promise.all([
    salesReadable
      ? supabase
        .from("sales_orders")
        .select("id, code, customer_id, order_date, delivery_address, reserved_warehouse_id, status, total_before_tax, vat_amount, total_amount, customers(id, full_name, code, phone), warehouses:reserved_warehouse_id(id, name), sales_order_items(id, product_id, quantity, unit_price, vat_rate, discount_amount, line_amount, delivered_qty, products(id, name, unit))")
        .order("order_date", { ascending: false })
        .limit(120)
      : Promise.resolve({ data: [] as RawSalesOrderRow[], error: null }),
    salesReadable
      ? supabase
        .from("stock_reservations")
        .select("id, sales_order_id, sales_order_item_id, warehouse_id, product_id, batch_no, expiry_date, reserved_qty, fulfilled_qty, status, products(id, name, unit), warehouses(id, name), sales_orders(id, code)")
        .order("created_at", { ascending: false })
        .limit(160)
      : Promise.resolve({ data: [] as RawReservationRow[], error: null }),
    supabase
      .from("delivery_orders")
      .select("id, code, sales_order_id, warehouse_id, delivery_date, receiver_name, status, posted_at, warehouses(id, name), sales_orders(id, code, customers(full_name)), delivery_order_items(id, product_id, batch_no, expiry_date, planned_qty, delivered_qty, products(id, name, unit))")
      .order("delivery_date", { ascending: false })
      .limit(120),
    salesReadable
      ? supabase
        .from("sales_invoices")
        .select("id, code, customer_id, sales_order_id, delivery_order_id, invoice_date, total_amount, outstanding_amount, status, vat_invoice_id, customers(full_name)")
        .not("delivery_order_id", "is", null)
        .order("invoice_date", { ascending: false })
        .limit(120)
      : Promise.resolve({ data: [] as RawWorkflowInvoiceRow[], error: null }),
  ]);

  const error = orders.error || reservations.error || deliveries.error || invoices.error;
  if (error) return { error: error.message, missingMigration: isSchemaError(error.message) };

  return {
    customers: (customers.data ?? []) as SalesCustomer[],
    products: ((products.data ?? []) as SalesProduct[]).map((product) => ({
      ...product,
      retail_price: Number(product.retail_price ?? 0),
      vat_rate: Number(product.vat_rate ?? 10),
    })),
    warehouses: (warehouses.data ?? []) as SalesWarehouse[],
    availability: ((availability.data ?? []) as StockAvailabilityRow[]).map((row) => ({
      ...row,
      quantity_on_hand: Number(row.quantity_on_hand ?? 0),
      reserved_qty: Number(row.reserved_qty ?? 0),
      available_qty: Number(row.available_qty ?? 0),
    })),
    orders: ((orders.data ?? []) as unknown as RawSalesOrderRow[]).map((order) => ({
      ...order,
      total_before_tax: Number(order.total_before_tax ?? 0),
      vat_amount: Number(order.vat_amount ?? 0),
      total_amount: Number(order.total_amount ?? 0),
      customers: normalizeRelation(order.customers),
      warehouses: normalizeRelation(order.warehouses),
      sales_order_items: (order.sales_order_items ?? []).map((item) => ({
        ...item,
        quantity: Number(item.quantity ?? 0),
        unit_price: Number(item.unit_price ?? 0),
        vat_rate: Number(item.vat_rate ?? 0),
        discount_amount: Number(item.discount_amount ?? 0),
        line_amount: Number(item.line_amount ?? 0),
        delivered_qty: Number(item.delivered_qty ?? 0),
        products: normalizeRelation(item.products),
      })),
    })) as SalesOrderRow[],
    reservations: ((reservations.data ?? []) as unknown as RawReservationRow[]).map((row) => ({
      ...row,
      reserved_qty: Number(row.reserved_qty ?? 0),
      fulfilled_qty: Number(row.fulfilled_qty ?? 0),
      products: normalizeRelation(row.products),
      warehouses: normalizeRelation(row.warehouses),
      sales_orders: normalizeRelation(row.sales_orders),
    })) as ReservationRow[],
    deliveries: ((deliveries.data ?? []) as unknown as RawDeliveryOrderRow[]).map((delivery) => ({
      ...delivery,
      warehouses: normalizeRelation(delivery.warehouses),
      sales_orders: (() => {
        const salesOrder = normalizeRelation(delivery.sales_orders);
        return salesOrder ? { ...salesOrder, customers: normalizeRelation(salesOrder.customers) } : null;
      })(),
      delivery_order_items: (delivery.delivery_order_items ?? []).map((item) => ({
        ...item,
        planned_qty: Number(item.planned_qty ?? 0),
        delivered_qty: Number(item.delivered_qty ?? 0),
        products: normalizeRelation(item.products),
      })),
    })) as DeliveryOrderRow[],
    invoices: ((invoices.data ?? []) as unknown as RawWorkflowInvoiceRow[]).map((invoice) => ({
      ...invoice,
      total_amount: Number(invoice.total_amount ?? 0),
      outstanding_amount: Number(invoice.outstanding_amount ?? 0),
      customers: normalizeRelation(invoice.customers),
    })) as WorkflowInvoiceRow[],
    capabilities: {
      canWriteSales: hasPermission(rbac, "SALES", "WRITE"),
      canWriteDelivery: hasPermission(rbac, "DELIVERY", "WRITE") || hasPermission(rbac, "INVENTORY", "WRITE") || hasPermission(rbac, "SALES", "WRITE"),
      canViewPrices: salesReadable,
    },
  };
}

export async function createSalesOrder(input: z.infer<typeof salesOrderSchema>): Promise<Result> {
  const authorization = await requireSalesWrite();
  if (!authorization.success) return authorization;

  const parsed = salesOrderSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const employeeId = await currentEmployeeId(supabase);
  const { data: order, error: orderError } = await supabase
    .from("sales_orders")
    .insert({
      code: clean(parsed.data.code) ?? documentCode("SO"),
      customer_id: parsed.data.customerId,
      order_date: parsed.data.orderDate,
      delivery_address: clean(parsed.data.deliveryAddress),
      salesperson_id: employeeId,
    })
    .select("id")
    .single();

  if (orderError || !order) return { success: false, error: orderError?.message ?? "Không thể tạo đơn bán hàng." };

  const { error: itemError } = await supabase.from("sales_order_items").insert(parsed.data.items.map((item) => ({
    sales_order_id: order.id,
    product_id: item.productId,
    quantity: item.quantity,
    unit_price: item.unitPrice,
    vat_rate: item.vatRate,
    discount_amount: item.discountAmount,
    line_amount: Number((item.quantity * item.unitPrice - item.discountAmount).toFixed(2)),
  })));

  if (itemError) {
    await supabase.from("sales_orders").delete().eq("id", order.id);
    return { success: false, error: itemError.message };
  }

  refresh();
  return { success: true };
}

export async function confirmSalesOrder(input: z.infer<typeof confirmSchema>): Promise<Result> {
  const authorization = await requireSalesWrite();
  if (!authorization.success) return authorization;

  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_sales_order", {
    p_sales_order_id: parsed.data.salesOrderId,
    p_warehouse_id: parsed.data.warehouseId,
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function createDeliveryFromSalesOrder(input: z.infer<typeof deliverySchema>): Promise<Result> {
  const authorization = await requireDeliveryWrite();
  if (!authorization.success) return authorization;

  const parsed = deliverySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_delivery_from_sales_order", {
    p_sales_order_id: parsed.data.salesOrderId,
    p_delivery_date: parsed.data.deliveryDate,
    p_receiver_name: clean(parsed.data.receiverName),
  });

  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function postDeliveryOrder(id: string): Promise<Result> {
  const authorization = await requireDeliveryWrite();
  if (!authorization.success) return authorization;

  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("post_delivery_order", { p_delivery_order_id: parsed.data.id });
  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function createInvoiceFromDelivery(id: string): Promise<Result> {
  const authorization = await requireSalesWrite();
  if (!authorization.success) return authorization;

  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_sales_invoice_from_delivery", { p_delivery_order_id: parsed.data.id });
  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

export async function postWorkflowSalesInvoice(id: string): Promise<Result> {
  const authorization = await requireSalesWrite();
  if (!authorization.success) return authorization;

  const parsed = idSchema.safeParse({ id });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("post_sales_invoice", { p_invoice_id: parsed.data.id });
  if (error) return { success: false, error: error.message };
  refresh();
  return { success: true };
}

function isSchemaError(message: string) {
  return message.includes("schema cache") || message.includes("Could not find the table") || message.includes("does not exist");
}
