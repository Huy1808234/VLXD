-- Migration: Module 2 - Inventory Management
-- Description: Adds stock tracking to products and an inventory_transactions log table.

-- 1. Modify products table
ALTER TABLE public.products ADD COLUMN stock_quantity NUMERIC DEFAULT 0;
ALTER TABLE public.products ADD COLUMN is_active BOOLEAN DEFAULT true;

-- 2. Create Enums for inventory
CREATE TYPE inventory_transaction_type AS ENUM ('IMPORT', 'SALE', 'ADJUSTMENT');

-- 3. Create inventory_transactions table
CREATE TABLE public.inventory_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    transaction_type inventory_transaction_type NOT NULL,
    quantity_changed NUMERIC NOT NULL,
    stock_after NUMERIC NOT NULL,
    reference_id UUID, -- order_id if SALE, or import receipt id
    note TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id) -- Assuming auth.users exists in Supabase
);

-- 4. Row Level Security
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow all actions for authenticated users" ON public.inventory_transactions FOR ALL USING (true);
