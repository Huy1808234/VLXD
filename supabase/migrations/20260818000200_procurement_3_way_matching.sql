-- Procurement, receiving and accounts payable with item-level 3-way matching.

-- These master tables are prerequisites for this module. IF NOT EXISTS keeps the
-- migration compatible with installations that already have the inventory module.
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'Đơn vị',
  retail_price NUMERIC(18,2) NOT NULL DEFAULT 0,
  wholesale_price NUMERIC(18,2) NOT NULL DEFAULT 0,
  stock_quantity NUMERIC(18,3) NOT NULL DEFAULT 0,
  min_stock_threshold NUMERIC(18,3) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.warehouses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  address TEXT,
  manager_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tax_code TEXT UNIQUE,
  phone TEXT,
  address TEXT,
  debt_balance NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debt_balance >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  total_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  ordered_quantity NUMERIC(18,3) NOT NULL CHECK (ordered_quantity > 0),
  unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
  UNIQUE (po_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.goods_receipt_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  po_id UUID NOT NULL REFERENCES public.purchase_orders(id),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  received_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'POSTED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.goods_receipt_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  grn_id UUID NOT NULL REFERENCES public.goods_receipt_notes(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  batch_no TEXT,
  expiry_date DATE,
  received_quantity NUMERIC(18,3) NOT NULL CHECK (received_quantity > 0),
  note TEXT,
  CHECK (expiry_date IS NULL OR batch_no IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.purchase_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_no TEXT NOT NULL,
  po_id UUID NOT NULL REFERENCES public.purchase_orders(id),
  grn_id UUID NOT NULL REFERENCES public.goods_receipt_notes(id),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  total_amount NUMERIC(18,2) NOT NULL CHECK (total_amount >= 0),
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'MATCHED', 'POSTED', 'REJECTED', 'VOID')),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, invoice_no)
);

-- Required for a real 3-way match: compare each invoice product/quantity/price,
-- instead of accepting a matching grand total only.
CREATE TABLE IF NOT EXISTS public.purchase_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_invoice_id UUID NOT NULL REFERENCES public.purchase_invoices(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  invoiced_quantity NUMERIC(18,3) NOT NULL CHECK (invoiced_quantity > 0),
  unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
  UNIQUE (purchase_invoice_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.supplier_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id),
  purchase_invoice_id UUID UNIQUE REFERENCES public.purchase_invoices(id),
  entry_type TEXT NOT NULL CHECK (entry_type IN ('INVOICE', 'PAYMENT', 'ADJUSTMENT')),
  debit_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (debit_amount > 0 OR credit_amount > 0)
);

CREATE INDEX IF NOT EXISTS purchase_orders_supplier_id_idx ON public.purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS goods_receipt_notes_po_id_idx ON public.goods_receipt_notes(po_id);
CREATE INDEX IF NOT EXISTS purchase_invoices_supplier_id_idx ON public.purchase_invoices(supplier_id);
CREATE INDEX IF NOT EXISTS supplier_ledger_entries_supplier_id_idx ON public.supplier_ledger_entries(supplier_id, entry_date DESC);

CREATE OR REPLACE FUNCTION public.set_procurement_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;

CREATE OR REPLACE FUNCTION public.recalculate_purchase_order_total()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_po UUID;
BEGIN
  target_po := COALESCE(NEW.po_id, OLD.po_id);
  UPDATE public.purchase_orders SET total_amount = COALESCE((
    SELECT SUM(ordered_quantity * unit_price) FROM public.purchase_order_items WHERE po_id = target_po
  ), 0) WHERE id = target_po;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.post_purchase_invoice(p_invoice_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.purchase_invoices%ROWTYPE;
DECLARE computed_total NUMERIC(18,2);
DECLARE mismatch TEXT;
BEGIN
  SELECT * INTO inv FROM public.purchase_invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Không tìm thấy hóa đơn mua hàng'; END IF;
  IF inv.status = 'POSTED' THEN RAISE EXCEPTION 'Hóa đơn đã được ghi sổ'; END IF;
  IF inv.status IN ('VOID', 'REJECTED') THEN RAISE EXCEPTION 'Hóa đơn không thể ghi sổ'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.goods_receipt_notes WHERE id = inv.grn_id AND po_id = inv.po_id AND status = 'POSTED') THEN
    RAISE EXCEPTION 'Phiếu nhập kho chưa được ghi sổ hoặc không thuộc đơn đặt hàng';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchase_orders WHERE id = inv.po_id AND supplier_id = inv.supplier_id AND status <> 'CANCELLED') THEN
    RAISE EXCEPTION 'Nhà cung cấp không khớp với đơn đặt hàng';
  END IF;
  SELECT COALESCE(SUM(invoiced_quantity * unit_price), 0) INTO computed_total FROM public.purchase_invoice_items WHERE purchase_invoice_id = inv.id;
  IF abs(computed_total - inv.total_amount) > 0.01 THEN RAISE EXCEPTION 'Tổng hóa đơn không khớp chi tiết hóa đơn'; END IF;
  SELECT string_agg(name, ', ') INTO mismatch FROM (
    SELECT p.name
    FROM public.purchase_invoice_items ii
    JOIN public.products p ON p.id = ii.product_id
    LEFT JOIN public.purchase_order_items poi ON poi.po_id = inv.po_id AND poi.product_id = ii.product_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(received_quantity), 0) AS quantity
      FROM public.goods_receipt_items WHERE grn_id = inv.grn_id AND product_id = ii.product_id
    ) grn ON true
    WHERE ii.purchase_invoice_id = inv.id
      AND (poi.id IS NULL OR ii.invoiced_quantity > grn.quantity OR ii.unit_price <> poi.unit_price)
  ) mismatched_items;
  IF mismatch IS NOT NULL THEN RAISE EXCEPTION '3-Way Matching không đạt: %', mismatch; END IF;
  UPDATE public.purchase_invoices SET status = 'POSTED', posted_at = now() WHERE id = inv.id;
  INSERT INTO public.supplier_ledger_entries (supplier_id, purchase_invoice_id, entry_type, credit_amount, entry_date, note)
  VALUES (inv.supplier_id, inv.id, 'INVOICE', inv.total_amount, inv.invoice_date, 'Ghi nhận công nợ từ hóa đơn ' || inv.invoice_no);
  UPDATE public.suppliers SET debt_balance = debt_balance + inv.total_amount WHERE id = inv.supplier_id;
END; $$;

CREATE TRIGGER purchase_order_items_recalculate_total AFTER INSERT OR UPDATE OR DELETE ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.recalculate_purchase_order_total();
CREATE TRIGGER suppliers_set_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_procurement_updated_at();
CREATE TRIGGER purchase_orders_set_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.set_procurement_updated_at();
CREATE TRIGGER goods_receipt_notes_set_updated_at BEFORE UPDATE ON public.goods_receipt_notes FOR EACH ROW EXECUTE FUNCTION public.set_procurement_updated_at();
CREATE TRIGGER purchase_invoices_set_updated_at BEFORE UPDATE ON public.purchase_invoices FOR EACH ROW EXECUTE FUNCTION public.set_procurement_updated_at();

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goods_receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_ledger_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Procurement read" ON public.suppliers FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement write" ON public.suppliers FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE')) WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));
CREATE POLICY "Procurement read" ON public.purchase_orders FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement write" ON public.purchase_orders FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE')) WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));
CREATE POLICY "Procurement read" ON public.purchase_order_items FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement write" ON public.purchase_order_items FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE')) WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));
CREATE POLICY "Procurement read" ON public.goods_receipt_notes FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement write" ON public.goods_receipt_notes FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE')) WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));
CREATE POLICY "Procurement read" ON public.goods_receipt_items FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement write" ON public.goods_receipt_items FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE')) WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));
CREATE POLICY "Procurement read" ON public.purchase_invoices FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement write" ON public.purchase_invoices FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE')) WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));
CREATE POLICY "Procurement read" ON public.purchase_invoice_items FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement write" ON public.purchase_invoice_items FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE')) WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));
CREATE POLICY "Procurement ledger read" ON public.supplier_ledger_entries FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));

INSERT INTO public.permissions (module_name, action, description) VALUES
  ('PROCUREMENT', 'READ', 'Xem mua hàng, nhập kho và công nợ nhà cung cấp'),
  ('PROCUREMENT', 'WRITE', 'Lập đơn mua, nhập kho và hóa đơn mua')
ON CONFLICT (module_name, action) DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM public.roles r CROSS JOIN public.permissions p
WHERE p.module_name = 'PROCUREMENT' AND r.name IN ('Admin', 'KeToan', 'ThuKho')
ON CONFLICT DO NOTHING;

GRANT EXECUTE ON FUNCTION public.post_purchase_invoice(UUID) TO authenticated;
