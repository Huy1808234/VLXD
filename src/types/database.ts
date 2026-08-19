export type CustomerType = 'CONG_TRINH' | 'VANG_LAI';
export type OrderStatus = 'DRAFT' | 'CONFIRMED' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';
export type TransactionType = 'IN' | 'OUT';
export type ReferenceType = 'ORDER_PAYMENT' | 'SALARY_ADVANCE' | 'OTHER';
export type InventoryTransactionType = 'IMPORT' | 'SALE' | 'ADJUSTMENT';
export type TripStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type PurchaseOrderStatus = 'DRAFT' | 'APPROVED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED';
export type GoodsReceiptStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';
export type PurchaseInvoiceStatus = 'DRAFT' | 'MATCHED' | 'POSTED' | 'REJECTED' | 'VOID';
export type EmployeeStatus = 'ACTIVE' | 'INACTIVE';
export type LedgerEntryType = 'INVOICE' | 'PAYMENT' | 'ADJUSTMENT';
export type VatInvoiceType = 'INPUT' | 'OUTPUT';
export type VatVerificationStatus = 'NEW' | 'VERIFIED' | 'PARTIAL_MATCH' | 'NOT_FOUND' | 'NEEDS_REVIEW';
export type VatInvoiceStatus = 'NEW' | 'VERIFIED' | 'MATCHED' | 'PARTIALLY_MATCHED' | 'NEEDS_REVIEW' | 'REJECTED' | 'DECLARED';
export type VatMatchStatus = 'PENDING' | 'MATCHED' | 'PARTIAL' | 'MISMATCH' | 'REJECTED';
export type TaxAlertStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
export type TaxAlertSeverity = 'INFO' | 'WARNING' | 'HIGH' | 'CRITICAL';
export type SalesInvoiceStatus = 'DRAFT' | 'POSTED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'VOID';
export type CustomerPaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'CARD' | 'OFFSET' | 'OTHER';

export interface Customer {
  id: string;
  full_name: string;
  phone: string | null;
  customer_type: CustomerType;
  address: string | null;
  debt_limit: number;
  created_at: string;
  updated_at: string;
}

export interface ShippingZone {
  id: string;
  zone_name: string;
  fee_per_trip: number;
  created_at: string;
}

export interface Product {
  id: string;
  sku: string | null;
  name: string;
  unit: string;
  category_id: string;
  base_uom_id: string;
  purchase_uom_id: string;
  sales_uom_id: string;
  costing_method: 'WEIGHTED_AVERAGE';
  track_batch: boolean;
  retail_price: number;
  wholesale_price: number;
  stock_quantity: number;
  min_stock_threshold: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProductCategory {
  id: string;
  parent_id: string | null;
  code: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Uom {
  id: string;
  code: string;
  name: string;
  dimension: 'COUNT' | 'MASS' | 'VOLUME' | 'LENGTH' | 'UNKNOWN';
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UomConversion {
  id: string;
  product_id: string | null;
  from_uom_id: string;
  to_uom_id: string;
  conversion_rate: number;
  is_active: boolean;
  created_at: string;
}

export interface Order {
  id: string;
  customer_id: string | null;
  shipping_zone_id: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  total_amount: number;
  shipping_fee: number;
  total_payment: number;
  created_at: string;
  updated_at: string;
  
  // Relations for joining
  customer?: Customer;
  shipping_zone?: ShippingZone;
  order_items?: OrderItem[];
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  trips_count: number;
  volume_per_trip: number;
  unit_price: number;
  total_price: number;
  created_at: string;

  // Relations
  product?: Product;
}

export interface CashbookTransaction {
  id: string;
  transaction_type: TransactionType;
  amount: number;
  reference_type: ReferenceType;
  reference_id: string | null;
  description: string | null;
  created_at: string;
}

export interface InventoryTransaction {
  id: string;
  product_id: string;
  transaction_type: InventoryTransactionType;
  quantity_changed: number;
  stock_after: number;
  reference_id: string | null;
  note: string | null;
  created_at: string;
  created_by: string | null;
}

export interface Vehicle {
  id: string;
  plate_number: string;
  payload_capacity: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Driver {
  id: string;
  full_name: string;
  phone: string | null;
  base_salary: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Trip {
  id: string;
  order_id: string | null;
  driver_id: string | null;
  vehicle_id: string | null;
  trip_date: string;
  fuel_quota: number;
  status: TripStatus;
  note: string | null;
  created_at: string;
  updated_at: string;

  // Relations
  order?: Order;
  driver?: Driver;
  vehicle?: Vehicle;
}

export interface Supplier {
  id: string;
  name: string;
  tax_code: string | null;
  phone: string | null;
  address: string | null;
  debt_balance: number;
}

export interface Warehouse {
  id: string;
  name: string;
  address: string | null;
  manager_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Employee {
  id: string;
  employee_code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  department: string | null;
  position: string | null;
  status: EmployeeStatus;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

export interface Permission {
  id: string;
  module_name: string;
  action: string;
  description: string | null;
  created_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  role_id: string | null;
  employee_id: string | null;
  is_active: boolean;
  last_login: string | null;
  created_at: string;
  updated_at: string;
}

export interface PurchaseOrder {
  id: string;
  code: string;
  supplier_id: string;
  total_amount: number;
  status: PurchaseOrderStatus;
  created_at: string;
}

export interface PurchaseOrderItem {
  id: string;
  po_id: string;
  product_id: string;
  ordered_quantity: number;
  uom_id: string;
  base_quantity: number | null;
  unit_price: number;
}

export interface GoodsReceiptNote {
  id: string;
  code: string;
  po_id: string;
  warehouse_id: string;
  received_date: string;
  status: GoodsReceiptStatus;
}

export interface GoodsReceiptItem {
  id: string;
  grn_id: string;
  product_id: string;
  batch_no: string | null;
  expiry_date: string | null;
  received_quantity: number;
  uom_id: string;
  base_quantity: number | null;
  estimated_unit_cost: number | null;
  note: string | null;
}

export interface PurchaseInvoice {
  id: string;
  invoice_no: string;
  po_id: string;
  grn_id: string;
  supplier_id: string;
  total_amount: number;
  invoice_date: string;
  status: PurchaseInvoiceStatus;
}

export interface PurchaseInvoiceItem {
  id: string;
  purchase_invoice_id: string;
  product_id: string;
  invoiced_quantity: number;
  uom_id: string;
  base_quantity: number | null;
  unit_price: number;
}

export interface SupplierLedgerEntry {
  id: string;
  supplier_id: string;
  purchase_invoice_id: string | null;
  entry_type: LedgerEntryType;
  debit_amount: number;
  credit_amount: number;
  entry_date: string;
  note: string | null;
  created_at: string;
}

export interface VatInvoice {
  id: string;
  invoice_type: VatInvoiceType;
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
  verification_status: VatVerificationStatus;
  risk_score: number;
  status: VatInvoiceStatus;
  xml_file_url: string | null;
  xml_hash: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface VatInvoiceItem {
  id: string;
  vat_invoice_id: string;
  product_id: string | null;
  raw_description: string;
  quantity: number;
  uom_id: string | null;
  unit_price: number;
  vat_rate: number;
  amount: number;
}

export interface VatDocumentMatch {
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
  match_status: VatMatchStatus;
  matched_at: string;
  note: string | null;
}

export interface VatProductCoverage {
  id: string;
  product_id: string;
  tax_period: string;
  verified_input_quantity: number;
  output_quantity: number;
  available_quantity: number;
  status: 'OK' | 'NEGATIVE' | 'REVIEW';
  updated_at: string;
}

export interface TaxComplianceAlert {
  id: string;
  alert_type: string;
  severity: TaxAlertSeverity;
  entity_type: string;
  entity_id: string | null;
  tax_period: string | null;
  message: string;
  recommendation: string | null;
  status: TaxAlertStatus;
  dedupe_key: string;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  resolution_note: string | null;
}

export interface SalesInvoice {
  id: string;
  code: string;
  customer_id: string;
  sales_order_id: string | null;
  vat_invoice_id: string | null;
  invoice_date: string;
  due_date: string | null;
  total_before_tax: number;
  vat_amount: number;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  status: SalesInvoiceStatus;
  posted_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface SalesInvoiceItem {
  id: string;
  sales_invoice_id: string;
  product_id: string;
  quantity: number;
  uom_id: string | null;
  input_uom_id: string | null;
  conversion_rate: number | null;
  base_quantity: number | null;
  unit_price: number;
  vat_rate: number;
  line_amount: number;
}

export interface InventoryBalance {
  id: string;
  warehouse_id: string;
  product_id: string;
  batch_no: string;
  expiry_date: string;
  quantity_on_hand: number;
  reserved_qty: number;
  on_hand_qty: number;
  available_qty: number;
  average_unit_cost: number;
  inventory_value: number;
  updated_at: string;
}

export interface StockMovement {
  id: string;
  code: string;
  movement_type: 'PURCHASE_RECEIPT' | 'SALES_DELIVERY' | 'SALES_RETURN' | 'STOCK_TRANSFER' | 'SHRINKAGE' | 'STOCK_COUNT' | 'ADJUSTMENT';
  reference_type: string | null;
  reference_id: string | null;
  warehouse_id: string;
  posting_date: string;
  status: 'DRAFT' | 'POSTED' | 'VOID';
  created_by: string | null;
  posted_at: string;
  reversal_of_movement_id: string | null;
  created_at: string;
}

export interface StockMovementItem {
  id: string;
  movement_id: string;
  product_id: string;
  batch_no: string;
  expiry_date: string;
  quantity: number;
  unit_cost: number;
  input_quantity: number | null;
  input_uom_id: string | null;
  conversion_rate: number | null;
  base_quantity: number | null;
  total_cost: number | null;
  source_type: string | null;
  source_id: string | null;
  source_line_id: string | null;
  created_at: string;
}

export interface CustomerPayment {
  id: string;
  code: string;
  customer_id: string;
  payment_date: string;
  payment_method: CustomerPaymentMethod;
  bank_account_id: string | null;
  amount: number;
  unapplied_amount: number;
  reference_no: string | null;
  note: string | null;
  status: 'POSTED' | 'VOID';
  idempotency_key: string | null;
  voided_at: string | null;
  voided_by: string | null;
  void_note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface PaymentAllocation {
  id: string;
  payment_id: string;
  invoice_id: string;
  allocated_amount: number;
  created_at: string;
}

export interface CustomerCreditProfile {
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
  updated_at: string;
}
