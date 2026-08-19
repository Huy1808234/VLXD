-- Migration: 00000 - Initial RBAC Schema
-- Description: Creates Roles, Permissions, Role_Permissions, and User_Profiles tables.

-- 1. Create roles table
CREATE TABLE public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create permissions table
CREATE TABLE public.permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_name TEXT NOT NULL, -- e.g., 'SALES', 'INVENTORY', 'ACCOUNTING'
    action TEXT NOT NULL,      -- e.g., 'READ', 'WRITE', 'DELETE'
    description TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(module_name, action)
);

-- 3. Create role_permissions (Junction table)
CREATE TABLE public.role_permissions (
    role_id UUID REFERENCES public.roles(id) ON DELETE CASCADE,
    permission_id UUID REFERENCES public.permissions(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- 4. Create user_profiles linking to Supabase auth.users
CREATE TABLE public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    role_id UUID REFERENCES public.roles(id) ON DELETE SET NULL,
    employee_id TEXT UNIQUE,
    is_active BOOLEAN DEFAULT true,
    last_login TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Row Level Security (RLS)
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all actions for authenticated users" ON public.roles FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.permissions FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.role_permissions FOR ALL USING (true);
CREATE POLICY "Allow all actions for authenticated users" ON public.user_profiles FOR ALL USING (true);

-- 6. Seed data for basic roles
INSERT INTO public.roles (name, description) VALUES
('Admin', 'Quản trị viên toàn quyền'),
('Sales', 'Nhân viên kinh doanh'),
('KeToan', 'Kế toán'),
('ThuKho', 'Thủ kho');

-- 7. Seed data for permissions
INSERT INTO public.permissions (module_name, action, description) VALUES
('DASHBOARD', 'READ', 'Xem tổng quan'),
('SALES', 'READ', 'Xem bán hàng (cân xe)'),
('SALES', 'WRITE', 'Tạo bán hàng (cân xe)'),
('ORDERS', 'READ', 'Xem đơn hàng'),
('ORDERS', 'WRITE', 'Tạo, sửa đơn hàng'),
('INVENTORY', 'READ', 'Xem kho bãi, vật tư'),
('INVENTORY', 'WRITE', 'Quản lý kho bãi, nhập/xuất/chuyển kho'),
('DISPATCH', 'READ', 'Xem điều phối xe'),
('DISPATCH', 'WRITE', 'Quản lý điều phối xe'),
('ACCOUNTING', 'READ', 'Xem công nợ, thu chi'),
('ACCOUNTING', 'WRITE', 'Thêm, sửa công nợ, thu chi'),
('CUSTOMERS', 'READ', 'Xem danh sách khách hàng, đối tác'),
('CUSTOMERS', 'WRITE', 'Thêm, sửa khách hàng, đối tác'),
('SYSTEM', 'READ', 'Xem thiết lập hệ thống, phân quyền'),
('SYSTEM', 'WRITE', 'Quản lý thiết lập, tài khoản, phân quyền');

-- 8. Assign permissions to Admin (All)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r, public.permissions p
WHERE r.name = 'Admin';

-- Assign permissions to Sales (DASHBOARD, SALES, ORDERS, CUSTOMERS)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r, public.permissions p
WHERE r.name = 'Sales' AND p.module_name IN ('DASHBOARD', 'SALES', 'ORDERS', 'CUSTOMERS');

-- Assign permissions to ThuKho (INVENTORY, DISPATCH)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r, public.permissions p
WHERE r.name = 'ThuKho' AND p.module_name IN ('INVENTORY', 'DISPATCH');

-- Assign permissions to KeToan (DASHBOARD, ACCOUNTING, CUSTOMERS, ORDERS)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r, public.permissions p
WHERE r.name = 'KeToan' AND p.module_name IN ('DASHBOARD', 'ACCOUNTING', 'CUSTOMERS', 'ORDERS');

-- 9. Trigger to automatically create a user_profile when a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.user_profiles (id, full_name, employee_id)
  VALUES (
    new.id, 
    COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    split_part(new.email, '@', 1)
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 10. Backfill existing users (just in case they already registered before this migration)
INSERT INTO public.user_profiles (id, full_name, employee_id)
SELECT id, COALESCE(raw_user_meta_data->>'full_name', email), split_part(email, '@', 1)
FROM auth.users
WHERE id NOT IN (SELECT id FROM public.user_profiles);

-- 11. Auto-assign Admin role to the first user (haihuy.3649)
UPDATE public.user_profiles
SET role_id = (SELECT id FROM public.roles WHERE name = 'Admin' LIMIT 1)
WHERE id = (SELECT id FROM auth.users WHERE email = 'haihuy.3649@gmail.com' LIMIT 1);
