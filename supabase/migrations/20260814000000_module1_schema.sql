-- Migration: Module 1 - Sales & Pricing
-- Description: Creates tables for customers, shipping_zones, products, orders, order_items, and cashbook_transactions.

-- 1. Create Enums
CREATE TYPE customer_type AS ENUM ('CONG_TRINH', 'VANG_LAI');
CREATE TYPE order_status AS ENUM ('DRAFT', 'CONFIRMED', 'DELIVERED', 'CANCELLED');
CREATE TYPE payment_status AS ENUM ('UNPAID', 'PARTIAL', 'PAID');
CREATE TYPE transaction_type AS ENUM ('IN', 'OUT');
CREATE TYPE reference_type AS ENUM ('ORDER_PAYMENT', 'SALARY_ADVANCE', 'OTHER');

-- 2. Create Tables
CREATE TABLE public.customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    phone TEXT,
    customer_type customer_type NOT NULL DEFAULT 'VANG_LAI',
    address TEXT,
    debt_limit NUMERIC DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.shipping_zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    zone_name TEXT NOT NULL,
    fee_per_trip NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    retail_price NUMERIC NOT NULL DEFAULT 0,
    wholesale_price NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
    shipping_zone_id UUID REFERENCES public.shipping_zones(id) ON DELETE SET NULL,
    status order_status NOT NULL DEFAULT 'DRAFT',
    payment_status payment_status NOT NULL DEFAULT 'UNPAID',
    total_amount NUMERIC NOT NULL DEFAULT 0, -- Total price of items
    shipping_fee NUMERIC NOT NULL DEFAULT 0, -- Fee based on shipping_zone
    total_payment NUMERIC NOT NULL DEFAULT 0, -- total_amount + shipping_fee
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
    quantity NUMERIC NOT NULL DEFAULT 1,
    unit_price NUMERIC NOT NULL DEFAULT 0,
    total_price NUMERIC NOT NULL DEFAULT 0, -- quantity * unit_price
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE public.cashbook_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_type transaction_type NOT NULL,
    amount NUMERIC NOT NULL,
    reference_type reference_type NOT NULL DEFAULT 'OTHER',
    reference_id UUID, -- E.g., order_id
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Row Level Security (RLS) - Basic setup
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipping_zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashbook_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all actions for authenticated users" ON public.customers FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.shipping_zones FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.products FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.orders FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.order_items FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.cashbook_transactions FOR ALL USING (true);

-- 4. Sample Data
INSERT INTO public.shipping_zones (zone_name, fee_per_trip) VALUES 
('Tân Phước', 20000),
('Châu Pha', 50000),
('Phú Mỹ', 30000);

INSERT INTO public.products (name, unit, retail_price, wholesale_price) VALUES
('Cát xây tô', 'Khối', 300000, 280000),
('Cát bê tông', 'Khối', 350000, 320000),
('Đá 1x2', 'Khối', 250000, 230000),
('Đá mi', 'Khối', 200000, 180000),
('Xi măng Hà Tiên', 'Bao', 90000, 85000);

INSERT INTO public.customers (full_name, phone, customer_type, address, debt_limit) VALUES
('Nguyễn Văn A (Vãng Lai)', '0901234567', 'VANG_LAI', 'Tân Phước', 0),
('Công ty Xây dựng Hưng Phát', '0912345678', 'CONG_TRINH', 'Châu Pha', 100000000);
