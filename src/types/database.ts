export type CustomerType = 'CONG_TRINH' | 'VANG_LAI';
export type OrderStatus = 'DRAFT' | 'CONFIRMED' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID';
export type TransactionType = 'IN' | 'OUT';
export type ReferenceType = 'ORDER_PAYMENT' | 'SALARY_ADVANCE' | 'OTHER';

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
  name: string;
  unit: string;
  retail_price: number;
  wholesale_price: number;
  created_at: string;
  updated_at: string;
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
