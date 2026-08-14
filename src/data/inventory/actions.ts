"use server";

import { createClient } from '../../supabase-clients/server';
import { revalidatePath } from 'next/cache';

export async function getProducts() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Error fetching products:', error);
    return { error: error.message };
  }
  return { data };
}

export async function getProductDetails(productId: string) {
  const supabase = await createClient();
  
  // 1. Get product info
  const { data: product, error: productError } = await supabase
    .from('products')
    .select('*')
    .eq('id', productId)
    .single();

  if (productError) {
    console.error('Error fetching product:', productError);
    return { error: productError.message };
  }

  // 2. Get inventory transactions
  const { data: transactions, error: txError } = await supabase
    .from('inventory_transactions')
    .select('*')
    .eq('product_id', productId)
    .order('created_at', { ascending: false });

  if (txError) {
    console.error('Error fetching transactions:', txError);
    return { error: txError.message };
  }

  return { product, transactions };
}

export async function createProduct(formData: any) {
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  
  // Create product
  const { data: product, error } = await supabase
    .from('products')
    .insert([
      {
        name: formData.name,
        unit: formData.unit,
        retail_price: formData.retail_price || 0,
        wholesale_price: formData.wholesale_price || 0,
        stock_quantity: formData.stock_quantity || 0,
      }
    ])
    .select()
    .single();

  if (error) {
    console.error('Error creating product:', error);
    return { error: error.message };
  }

  // If there's initial stock, create a transaction log
  if (formData.stock_quantity > 0) {
    await supabase.from('inventory_transactions').insert([
      {
        product_id: product.id,
        transaction_type: 'IMPORT',
        quantity_changed: formData.stock_quantity,
        stock_after: formData.stock_quantity,
        note: 'Tồn kho đầu kỳ',
        created_by: user?.user?.id
      }
    ]);
  }

  revalidatePath('/kho-bai');
  return { success: true, data: product };
}

export async function updateProduct(id: string, formData: any) {
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();

  // Get current stock to see if it changed manually
  const { data: currentProduct } = await supabase
    .from('products')
    .select('stock_quantity')
    .eq('id', id)
    .single();

  const { data, error } = await supabase
    .from('products')
    .update({
      name: formData.name,
      unit: formData.unit,
      retail_price: formData.retail_price || 0,
      wholesale_price: formData.wholesale_price || 0,
      stock_quantity: formData.stock_quantity,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    console.error('Error updating product:', error);
    return { error: error.message };
  }

  // Log adjustment if stock changed
  if (currentProduct && currentProduct.stock_quantity !== formData.stock_quantity) {
    const diff = formData.stock_quantity - currentProduct.stock_quantity;
    await supabase.from('inventory_transactions').insert([
      {
        product_id: id,
        transaction_type: 'ADJUSTMENT',
        quantity_changed: diff,
        stock_after: formData.stock_quantity,
        note: formData.note || 'Điều chỉnh thủ công',
        created_by: user?.user?.id
      }
    ]);
  }

  revalidatePath('/kho-bai');
  return { success: true, data };
}

export async function deleteProduct(id: string) {
  const supabase = await createClient();
  
  // Soft delete
  const { error } = await supabase
    .from('products')
    .update({ is_active: false })
    .eq('id', id);

  if (error) {
    console.error('Error deleting product:', error);
    return { error: error.message };
  }

  revalidatePath('/kho-bai');
  return { success: true };
}
