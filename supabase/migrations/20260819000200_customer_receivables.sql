-- Customer receivables, sales invoices, payments, credit checks and aging.

INSERT INTO public.permissions (module_name, action, description) VALUES
  ('RECEIVABLES', 'READ', 'Xem hóa đơn bán hàng, công nợ khách và lịch sử thu tiền'),
  ('RECEIVABLES', 'WRITE', 'Lập hóa đơn bán hàng và ghi nhận thu tiền khách'),
  ('RECEIVABLES', 'APPROVE', 'Duyệt vượt hạn mức công nợ và xử lý hồ sơ thu tiền')
ON CONFLICT (module_name, action) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE p.module_name = 'RECEIVABLES' AND r.name IN ('Admin', 'KeToan', 'Sales')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT,
  customer_type TEXT NOT NULL DEFAULT 'CONG_TRINH' CHECK (customer_type IN ('CONG_TRINH', 'VANG_LAI')),
  address TEXT,
  debt_limit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debt_limit >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS tax_code TEXT,
  ADD COLUMN IF NOT EXISTS salesperson_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS credit_limit NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_term_days INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customers_status_check'
  ) THEN
    ALTER TABLE public.customers
      ADD CONSTRAINT customers_status_check CHECK (status IN ('ACTIVE', 'NEEDS_REVIEW', 'BLOCKED', 'INACTIVE'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS customers_code_unique_idx
  ON public.customers(code)
  WHERE code IS NOT NULL AND code <> '';

CREATE TABLE IF NOT EXISTS public.sales_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  sales_order_id UUID,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  total_before_tax NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (total_before_tax >= 0),
  vat_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  total_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  paid_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  outstanding_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (outstanding_amount >= 0),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'POSTED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID')),
  posted_at TIMESTAMPTZ,
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (total_amount = total_before_tax + vat_amount),
  CHECK (paid_amount <= total_amount),
  CHECK (outstanding_amount = total_amount - paid_amount)
);

CREATE TABLE IF NOT EXISTS public.sales_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sales_invoice_id UUID NOT NULL REFERENCES public.sales_invoices(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  quantity NUMERIC(18,3) NOT NULL CHECK (quantity > 0),
  uom_id TEXT,
  unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
  vat_rate NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (vat_rate >= 0),
  line_amount NUMERIC(18,2) NOT NULL CHECK (line_amount >= 0),
  UNIQUE (sales_invoice_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.customer_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL DEFAULT 'CASH' CHECK (payment_method IN ('CASH', 'BANK_TRANSFER', 'CARD', 'OFFSET', 'OTHER')),
  bank_account_id UUID,
  amount NUMERIC(18,2) NOT NULL CHECK (amount > 0),
  reference_no TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'VOID')),
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.customer_payments(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES public.sales_invoices(id),
  allocated_amount NUMERIC(18,2) NOT NULL CHECK (allocated_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (payment_id, invoice_id)
);

CREATE TABLE IF NOT EXISTS public.customer_credit_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL UNIQUE REFERENCES public.customers(id) ON DELETE CASCADE,
  credit_limit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  payment_term_days INTEGER NOT NULL DEFAULT 0 CHECK (payment_term_days >= 0),
  current_debt NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (current_debt >= 0),
  blocked BOOLEAN NOT NULL DEFAULT false,
  note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.credit_check_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  sales_order_id UUID,
  sales_invoice_id UUID REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  current_debt NUMERIC(18,2) NOT NULL DEFAULT 0,
  new_order_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  projected_debt NUMERIC(18,2) NOT NULL DEFAULT 0,
  credit_limit NUMERIC(18,2) NOT NULL DEFAULT 0,
  result TEXT NOT NULL CHECK (result IN ('PASS', 'WARNING', 'BLOCKED', 'APPROVED_OVERRIDE')),
  checked_by UUID DEFAULT auth.uid(),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  note TEXT
);

CREATE TABLE IF NOT EXISTS public.customer_ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  sales_invoice_id UUID REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES public.customer_payments(id) ON DELETE SET NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('INVOICE', 'PAYMENT', 'ADJUSTMENT')),
  debit_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (debit_amount > 0 OR credit_amount > 0)
);

CREATE INDEX IF NOT EXISTS sales_invoices_customer_status_idx ON public.sales_invoices(customer_id, status, due_date);
CREATE INDEX IF NOT EXISTS sales_invoice_items_invoice_id_idx ON public.sales_invoice_items(sales_invoice_id);
CREATE INDEX IF NOT EXISTS customer_payments_customer_date_idx ON public.customer_payments(customer_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS customer_ledger_customer_date_idx ON public.customer_ledger_entries(customer_id, entry_date DESC);

CREATE OR REPLACE FUNCTION public.set_receivables_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS customers_receivables_set_updated_at ON public.customers;
CREATE TRIGGER customers_receivables_set_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.set_receivables_updated_at();

DROP TRIGGER IF EXISTS sales_invoices_set_updated_at ON public.sales_invoices;
CREATE TRIGGER sales_invoices_set_updated_at
  BEFORE UPDATE ON public.sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_receivables_updated_at();

DROP TRIGGER IF EXISTS customer_credit_profiles_set_updated_at ON public.customer_credit_profiles;
CREATE TRIGGER customer_credit_profiles_set_updated_at
  BEFORE UPDATE ON public.customer_credit_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_receivables_updated_at();

CREATE OR REPLACE FUNCTION public.assert_receivables_write_permission()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE')) THEN
    RAISE EXCEPTION 'Bạn không có quyền ghi nghiệp vụ công nợ khách hàng';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.recalculate_sales_invoice_total()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_invoice UUID;
  before_tax NUMERIC(18,2);
  vat_total NUMERIC(18,2);
BEGIN
  target_invoice := COALESCE(NEW.sales_invoice_id, OLD.sales_invoice_id);

  SELECT
    COALESCE(SUM(line_amount), 0),
    COALESCE(SUM(line_amount * vat_rate / 100), 0)
  INTO before_tax, vat_total
  FROM public.sales_invoice_items
  WHERE sales_invoice_id = target_invoice;

  UPDATE public.sales_invoices
  SET total_before_tax = round(before_tax, 2),
      vat_amount = round(vat_total, 2),
      total_amount = round(before_tax + vat_total, 2),
      outstanding_amount = round(before_tax + vat_total - paid_amount, 2)
  WHERE id = target_invoice AND status = 'DRAFT';

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_invoice_items_recalculate_total ON public.sales_invoice_items;
CREATE TRIGGER sales_invoice_items_recalculate_total
  AFTER INSERT OR UPDATE OR DELETE ON public.sales_invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_sales_invoice_total();

CREATE OR REPLACE FUNCTION public.prevent_locked_sales_invoice_item_change()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  invoice_status TEXT;
  invoice_id UUID;
BEGIN
  invoice_id := COALESCE(NEW.sales_invoice_id, OLD.sales_invoice_id);
  SELECT status INTO invoice_status FROM public.sales_invoices WHERE id = invoice_id;
  IF invoice_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Không thể thay đổi chi tiết hóa đơn bán hàng đã ghi sổ';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS sales_invoice_items_lock_guard ON public.sales_invoice_items;
CREATE TRIGGER sales_invoice_items_lock_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.sales_invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_sales_invoice_item_change();

CREATE OR REPLACE FUNCTION public.prevent_direct_sales_invoice_balance_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.receivables_workflow', true) IS DISTINCT FROM 'on'
    AND (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.paid_amount IS DISTINCT FROM OLD.paid_amount
      OR (OLD.status <> 'DRAFT' AND (
        NEW.customer_id IS DISTINCT FROM OLD.customer_id
        OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date
        OR NEW.due_date IS DISTINCT FROM OLD.due_date
        OR NEW.total_before_tax IS DISTINCT FROM OLD.total_before_tax
        OR NEW.vat_amount IS DISTINCT FROM OLD.vat_amount
        OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
        OR NEW.outstanding_amount IS DISTINCT FROM OLD.outstanding_amount
      ))
    )
  THEN
    RAISE EXCEPTION 'Công nợ hóa đơn chỉ được thay đổi qua nghiệp vụ ghi sổ hoặc thu tiền';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_invoices_balance_guard ON public.sales_invoices;
CREATE TRIGGER sales_invoices_balance_guard
  BEFORE UPDATE ON public.sales_invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_sales_invoice_balance_change();

CREATE OR REPLACE FUNCTION public.prevent_direct_customer_debt_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.current_debt IS DISTINCT FROM OLD.current_debt
    AND current_setting('app.receivables_workflow', true) IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Số dư công nợ khách chỉ được hệ thống tính từ hóa đơn và thu tiền';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS customer_credit_profiles_debt_guard ON public.customer_credit_profiles;
CREATE TRIGGER customer_credit_profiles_debt_guard
  BEFORE UPDATE ON public.customer_credit_profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_customer_debt_change();

CREATE OR REPLACE FUNCTION public.ensure_customer_credit_profile(p_customer_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.customer_credit_profiles (customer_id, credit_limit, payment_term_days, current_debt, blocked)
  SELECT c.id, COALESCE(c.credit_limit, c.debt_limit, 0), COALESCE(c.payment_term_days, 0), 0, c.status = 'BLOCKED'
  FROM public.customers c
  WHERE c.id = p_customer_id
  ON CONFLICT (customer_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.post_sales_invoice(p_invoice_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inv public.sales_invoices%ROWTYPE;
  profile public.customer_credit_profiles%ROWTYPE;
  computed_total NUMERIC(18,2);
  projected_debt NUMERIC(18,2);
  check_result TEXT;
BEGIN
  PERFORM public.assert_receivables_write_permission();

  SELECT * INTO inv FROM public.sales_invoices WHERE id = p_invoice_id AND status = 'DRAFT' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hóa đơn bán hàng không tồn tại hoặc không còn ở trạng thái nháp';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sales_invoice_items WHERE sales_invoice_id = inv.id) THEN
    RAISE EXCEPTION 'Hóa đơn bán hàng phải có ít nhất một dòng';
  END IF;

  SELECT round(COALESCE(SUM(line_amount + line_amount * vat_rate / 100), 0), 2)
  INTO computed_total
  FROM public.sales_invoice_items
  WHERE sales_invoice_id = inv.id;

  IF computed_total <= 0 OR abs(computed_total - inv.total_amount) > 0.01 THEN
    RAISE EXCEPTION 'Tổng hóa đơn không khớp chi tiết hóa đơn';
  END IF;

  PERFORM public.ensure_customer_credit_profile(inv.customer_id);
  SELECT * INTO profile FROM public.customer_credit_profiles WHERE customer_id = inv.customer_id FOR UPDATE;
  projected_debt := profile.current_debt + inv.total_amount;

  IF profile.blocked OR (profile.credit_limit > 0 AND projected_debt > profile.credit_limit) THEN
    check_result := CASE WHEN profile.blocked THEN 'BLOCKED' ELSE 'WARNING' END;
    INSERT INTO public.credit_check_logs (
      customer_id, sales_order_id, sales_invoice_id, current_debt, new_order_amount, projected_debt, credit_limit, result, note
    ) VALUES (
      inv.customer_id, inv.sales_order_id, inv.id, profile.current_debt, inv.total_amount, projected_debt, profile.credit_limit, check_result,
      'Hóa đơn vượt hạn mức hoặc khách đang bị chặn. Cần người có trách nhiệm xem xét.'
    );
    RAISE EXCEPTION 'Khách hàng vượt hạn mức công nợ hoặc đang bị chặn';
  END IF;

  PERFORM set_config('app.receivables_workflow', 'on', true);

  UPDATE public.sales_invoices
  SET status = 'POSTED',
      due_date = COALESCE(inv.due_date, inv.invoice_date + profile.payment_term_days),
      posted_at = now()
  WHERE id = inv.id;

  INSERT INTO public.customer_ledger_entries (customer_id, sales_invoice_id, entry_type, debit_amount, entry_date, note)
  VALUES (inv.customer_id, inv.id, 'INVOICE', inv.total_amount, inv.invoice_date, 'Ghi nhận công nợ từ hóa đơn ' || inv.code);

  UPDATE public.customer_credit_profiles
  SET current_debt = current_debt + inv.total_amount
  WHERE customer_id = inv.customer_id;

  INSERT INTO public.credit_check_logs (
    customer_id, sales_order_id, sales_invoice_id, current_debt, new_order_amount, projected_debt, credit_limit, result
  ) VALUES (
    inv.customer_id, inv.sales_order_id, inv.id, profile.current_debt, inv.total_amount, projected_debt, profile.credit_limit, 'PASS'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.recalculate_customer_receivable(p_customer_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  debt NUMERIC(18,2);
BEGIN
  SELECT COALESCE(SUM(outstanding_amount), 0)
  INTO debt
  FROM public.sales_invoices
  WHERE customer_id = p_customer_id AND status IN ('POSTED', 'PARTIALLY_PAID', 'OVERDUE');

  PERFORM public.ensure_customer_credit_profile(p_customer_id);
  PERFORM set_config('app.receivables_workflow', 'on', true);
  UPDATE public.customer_credit_profiles
  SET current_debt = debt
  WHERE customer_id = p_customer_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_customer_payment(
  p_customer_id UUID,
  p_amount NUMERIC,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_payment_method TEXT DEFAULT 'CASH',
  p_reference_no TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  payment_id UUID;
  remaining NUMERIC(18,2) := p_amount;
  invoice_row RECORD;
  allocation_amount NUMERIC(18,2);
BEGIN
  PERFORM public.assert_receivables_write_permission();

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Số tiền thu phải lớn hơn 0';
  END IF;

  INSERT INTO public.customer_payments (code, customer_id, payment_date, payment_method, amount, reference_no, note)
  VALUES (
    'CP-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6)),
    p_customer_id, p_payment_date, p_payment_method, p_amount, p_reference_no, p_note
  )
  RETURNING id INTO payment_id;

  PERFORM set_config('app.receivables_workflow', 'on', true);

  FOR invoice_row IN
    SELECT *
    FROM public.sales_invoices
    WHERE customer_id = p_customer_id
      AND status IN ('POSTED', 'PARTIALLY_PAID', 'OVERDUE')
      AND outstanding_amount > 0
    ORDER BY due_date NULLS LAST, invoice_date, created_at
    FOR UPDATE
  LOOP
    EXIT WHEN remaining <= 0;
    allocation_amount := LEAST(remaining, invoice_row.outstanding_amount);

    INSERT INTO public.payment_allocations(payment_id, invoice_id, allocated_amount)
    VALUES (payment_id, invoice_row.id, allocation_amount);

    UPDATE public.sales_invoices
    SET paid_amount = paid_amount + allocation_amount,
        outstanding_amount = outstanding_amount - allocation_amount,
        status = CASE
          WHEN outstanding_amount - allocation_amount <= 0.01 THEN 'PAID'
          ELSE 'PARTIALLY_PAID'
        END
    WHERE id = invoice_row.id;

    remaining := remaining - allocation_amount;
  END LOOP;

  INSERT INTO public.customer_ledger_entries (customer_id, payment_id, entry_type, credit_amount, entry_date, note)
  VALUES (p_customer_id, payment_id, 'PAYMENT', p_amount, p_payment_date, COALESCE(p_note, 'Ghi nhận thu tiền khách'));

  PERFORM public.recalculate_customer_receivable(p_customer_id);
  RETURN payment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_overdue_sales_invoices()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('app.receivables_workflow', 'on', true);

  UPDATE public.sales_invoices
  SET status = 'OVERDUE'
  WHERE status IN ('POSTED', 'PARTIALLY_PAID')
    AND outstanding_amount > 0
    AND due_date < current_date;
END;
$$;

CREATE OR REPLACE VIEW public.customer_receivable_aging AS
SELECT
  c.id AS customer_id,
  COALESCE(c.code, c.id::text) AS customer_code,
  c.full_name AS customer_name,
  COALESCE(ccp.credit_limit, c.credit_limit, c.debt_limit, 0) AS credit_limit,
  COALESCE(SUM(si.outstanding_amount), 0) AS total_debt,
  COALESCE(SUM(si.outstanding_amount) FILTER (WHERE si.due_date >= current_date OR si.due_date IS NULL), 0) AS not_due,
  COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date BETWEEN 1 AND 30), 0) AS due_1_30,
  COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date BETWEEN 31 AND 60), 0) AS due_31_60,
  COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date BETWEEN 61 AND 90), 0) AS due_61_90,
  COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date > 90), 0) AS due_over_90,
  MAX(si.due_date) FILTER (WHERE si.outstanding_amount > 0) AS latest_due_date
FROM public.customers c
LEFT JOIN public.customer_credit_profiles ccp ON ccp.customer_id = c.id
LEFT JOIN public.sales_invoices si ON si.customer_id = c.id AND si.status IN ('POSTED', 'PARTIALLY_PAID', 'OVERDUE')
GROUP BY c.id, c.code, c.full_name, c.credit_limit, c.debt_limit, ccp.credit_limit;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_credit_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_check_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_ledger_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Receivables read customers" ON public.customers FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ'));
CREATE POLICY "Receivables write customers" ON public.customers FOR ALL TO authenticated USING (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE')) WITH CHECK (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'));
CREATE POLICY "Receivables read products" ON public.products FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ'));
CREATE POLICY "Receivables write products" ON public.products FOR ALL TO authenticated USING (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE')) WITH CHECK (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'));
CREATE POLICY "Receivables read invoices" ON public.sales_invoices FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ'));
CREATE POLICY "Receivables write invoices" ON public.sales_invoices FOR ALL TO authenticated USING (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE')) WITH CHECK (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'));
CREATE POLICY "Receivables read invoice items" ON public.sales_invoice_items FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ'));
CREATE POLICY "Receivables write invoice items" ON public.sales_invoice_items FOR ALL TO authenticated USING (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE')) WITH CHECK (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'));
CREATE POLICY "Receivables read payments" ON public.customer_payments FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ'));
CREATE POLICY "Receivables write payments" ON public.customer_payments FOR ALL TO authenticated USING (public.has_permission('RECEIVABLES', 'WRITE')) WITH CHECK (public.has_permission('RECEIVABLES', 'WRITE'));
CREATE POLICY "Receivables read allocations" ON public.payment_allocations FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ'));
CREATE POLICY "Receivables write allocations" ON public.payment_allocations FOR ALL TO authenticated USING (public.has_permission('RECEIVABLES', 'WRITE')) WITH CHECK (public.has_permission('RECEIVABLES', 'WRITE'));
CREATE POLICY "Receivables read credit profiles" ON public.customer_credit_profiles FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ'));
CREATE POLICY "Receivables write credit profiles" ON public.customer_credit_profiles FOR ALL TO authenticated USING (public.has_permission('RECEIVABLES', 'APPROVE')) WITH CHECK (public.has_permission('RECEIVABLES', 'APPROVE'));
CREATE POLICY "Receivables read credit logs" ON public.credit_check_logs FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ'));
CREATE POLICY "Receivables read ledger" ON public.customer_ledger_entries FOR SELECT TO authenticated USING (public.has_permission('RECEIVABLES', 'READ'));

GRANT EXECUTE ON FUNCTION public.post_sales_invoice(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_customer_payment(UUID, NUMERIC, DATE, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_overdue_sales_invoices() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_customer_credit_profile(UUID) TO authenticated;
GRANT SELECT ON public.customer_receivable_aging TO authenticated;
