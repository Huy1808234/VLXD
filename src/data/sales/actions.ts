'use server';

import { createClient } from '@/supabase-clients/server';
import { Customer, Order, OrderItem, Product, ShippingZone } from '@/types/database';
import { revalidatePath } from 'next/cache';

export async function getCustomers(): Promise<Customer[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching customers:', error);
    return [];
  }
  return data as Customer[];
}

export async function getProducts(): Promise<Product[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching products:', error);
    return [];
  }
  return data as Product[];
}

export async function getShippingZones(): Promise<ShippingZone[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('shipping_zones')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching shipping zones:', error);
    return [];
  }
  return data as ShippingZone[];
}

export async function getOrders(): Promise<Order[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('orders')
    .select(`
      *,
      customer:customers(*),
      shipping_zone:shipping_zones(*)
    `)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching orders:', error);
    return [];
  }
  return data as Order[];
}

export async function createOrder(
  orderData: Omit<Order, 'id' | 'created_at' | 'updated_at'>,
  items: Omit<OrderItem, 'id' | 'created_at' | 'order_id'>[]
) {
  const supabase = await createClient();

  // 1. Validate customer type to handle payment status
  let isVangLai = false;
  if (orderData.customer_id) {
    const { data: customer } = await supabase
      .from('customers')
      .select('customer_type')
      .eq('id', orderData.customer_id)
      .single();
    
    if (customer?.customer_type === 'VANG_LAI') {
      isVangLai = true;
      orderData.payment_status = 'PAID'; // Khách vãng lai thu tiền mặt ngay
    }
  }

  // 2. Insert Order
  const { data: newOrder, error: orderError } = await supabase
    .from('orders')
    .insert([orderData])
    .select()
    .single();

  if (orderError || !newOrder) {
    console.error('Error creating order:', orderError);
    return { success: false, error: orderError?.message };
  }

  // 3. Insert Order Items
  const itemsToInsert = items.map(item => ({
    ...item,
    order_id: newOrder.id,
  }));

  const { error: itemsError } = await supabase
    .from('order_items')
    .insert(itemsToInsert);

  if (itemsError) {
    console.error('Error creating order items:', itemsError);
    // Cleanup order if items fail (in a real app, use Supabase RPC for transaction)
    await supabase.from('orders').delete().eq('id', newOrder.id);
    return { success: false, error: itemsError.message };
  }

  // 4. Create Cashbook Transaction if PAID (e.g. Vãng Lai)
  if (isVangLai) {
    const { error: cashbookError } = await supabase
      .from('cashbook_transactions')
      .insert([{
        transaction_type: 'IN',
        amount: newOrder.total_payment,
        reference_type: 'ORDER_PAYMENT',
        reference_id: newOrder.id,
        description: `Thu tiền mặt đơn hàng ${newOrder.id} - Khách Vãng Lai`,
      }]);

    if (cashbookError) {
      console.error('Error creating cashbook entry:', cashbookError);
    }
  }

  revalidatePath('/don-hang');
  return { success: true, order: newOrder };
}

export async function createCustomer(customerData: Omit<Customer, 'id' | 'created_at' | 'updated_at'>) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('customers')
    .insert([customerData])
    .select()
    .single();

  if (error) {
    console.error('Error creating customer:', error);
    return { success: false, error: error.message };
  }
  revalidatePath('/khach-hang');
  return { success: true, customer: data as Customer };
}
