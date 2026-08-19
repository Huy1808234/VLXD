"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "../../supabase-clients/server";

type ProductFormData = {
  name: string;
  unit: string;
  retail_price?: number;
  wholesale_price?: number;
  stock_quantity?: number;
  note?: string;
};

export async function getProducts() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching products:", error);
    return { error: error.message };
  }
  return { data };
}

export async function getProductDetails(productId: string) {
  const supabase = await createClient();

  const { data: product, error: productError } = await supabase
    .from("products")
    .select("*")
    .eq("id", productId)
    .single();

  if (productError) {
    console.error("Error fetching product:", productError);
    return { error: productError.message };
  }

  const { data: transactions, error: txError } = await supabase
    .from("stock_movement_items")
    .select("*, stock_movements(code, movement_type, posting_date, warehouse_id)")
    .eq("product_id", productId)
    .order("created_at", { ascending: false });

  if (txError) {
    console.error("Error fetching stock movements:", txError);
    return { error: txError.message };
  }

  return { product, transactions };
}

export async function createProduct(formData: ProductFormData) {
  const supabase = await createClient();
  const stockQuantity = formData.stock_quantity ?? 0;

  if (stockQuantity > 0) {
    return { error: "Initial stock must be posted through goods receipt or inventory adjustment." };
  }

  const { data: product, error } = await supabase
    .from("products")
    .insert([
      {
        name: formData.name,
        unit: formData.unit,
        retail_price: formData.retail_price || 0,
        wholesale_price: formData.wholesale_price || 0,
        stock_quantity: 0,
      },
    ])
    .select()
    .single();

  if (error) {
    console.error("Error creating product:", error);
    return { error: error.message };
  }

  revalidatePath("/kho-bai");
  return { success: true, data: product };
}

export async function updateProduct(id: string, formData: ProductFormData) {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("products")
    .update({
      name: formData.name,
      unit: formData.unit,
      retail_price: formData.retail_price || 0,
      wholesale_price: formData.wholesale_price || 0,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    console.error("Error updating product:", error);
    return { error: error.message };
  }

  revalidatePath("/kho-bai");
  return { success: true, data };
}

export async function deleteProduct(id: string) {
  const supabase = await createClient();

  const { error } = await supabase
    .from("products")
    .update({ is_active: false })
    .eq("id", id);

  if (error) {
    console.error("Error deleting product:", error);
    return { error: error.message };
  }

  revalidatePath("/kho-bai");
  return { success: true };
}
