-- Scope receivables data so Sales users only access customers assigned to them.

DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.name = 'Sales'
  AND p.module_name = 'RECEIVABLES'
  AND p.action = 'APPROVE';

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT up.employee_id
  FROM public.user_profiles up
  WHERE up.id = auth.uid()
    AND up.is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.can_view_all_customer_data()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin()
    OR public.has_permission('ACCOUNTING', 'READ')
    OR public.has_permission('RECEIVABLES', 'APPROVE');
$$;

CREATE OR REPLACE FUNCTION public.can_access_customer(p_customer_id UUID)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p_customer_id IS NOT NULL
    AND (
      public.can_view_all_customer_data()
      OR EXISTS (
        SELECT 1
        FROM public.customers c
        WHERE c.id = p_customer_id
          AND c.salesperson_id IS NOT NULL
          AND c.salesperson_id = public.current_employee_id()
      )
    );
$$;

CREATE OR REPLACE FUNCTION public.assert_customer_access(p_customer_id UUID)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.can_access_customer(p_customer_id) THEN
    RAISE EXCEPTION 'Bạn chỉ được truy cập khách hàng được gán cho mình';
  END IF;
END;
$$;

DROP POLICY IF EXISTS "Receivables read customers" ON public.customers;
DROP POLICY IF EXISTS "Receivables write customers" ON public.customers;
DROP POLICY IF EXISTS "Receivables read invoices" ON public.sales_invoices;
DROP POLICY IF EXISTS "Receivables write invoices" ON public.sales_invoices;
DROP POLICY IF EXISTS "Receivables read invoice items" ON public.sales_invoice_items;
DROP POLICY IF EXISTS "Receivables write invoice items" ON public.sales_invoice_items;
DROP POLICY IF EXISTS "Receivables read payments" ON public.customer_payments;
DROP POLICY IF EXISTS "Receivables write payments" ON public.customer_payments;
DROP POLICY IF EXISTS "Receivables read allocations" ON public.payment_allocations;
DROP POLICY IF EXISTS "Receivables write allocations" ON public.payment_allocations;
DROP POLICY IF EXISTS "Receivables read credit profiles" ON public.customer_credit_profiles;
DROP POLICY IF EXISTS "Receivables write credit profiles" ON public.customer_credit_profiles;
DROP POLICY IF EXISTS "Receivables read credit logs" ON public.credit_check_logs;
DROP POLICY IF EXISTS "Receivables read ledger" ON public.customer_ledger_entries;
DROP POLICY IF EXISTS "Scoped customers read" ON public.customers;
DROP POLICY IF EXISTS "Scoped customers insert" ON public.customers;
DROP POLICY IF EXISTS "Scoped customers update" ON public.customers;
DROP POLICY IF EXISTS "Scoped customers delete" ON public.customers;
DROP POLICY IF EXISTS "Scoped invoices read" ON public.sales_invoices;
DROP POLICY IF EXISTS "Scoped invoices insert" ON public.sales_invoices;
DROP POLICY IF EXISTS "Scoped invoices update" ON public.sales_invoices;
DROP POLICY IF EXISTS "Scoped invoice items read" ON public.sales_invoice_items;
DROP POLICY IF EXISTS "Scoped invoice items write" ON public.sales_invoice_items;
DROP POLICY IF EXISTS "Scoped payments read" ON public.customer_payments;
DROP POLICY IF EXISTS "Scoped payments write" ON public.customer_payments;
DROP POLICY IF EXISTS "Scoped allocations read" ON public.payment_allocations;
DROP POLICY IF EXISTS "Scoped allocations write" ON public.payment_allocations;
DROP POLICY IF EXISTS "Scoped credit profiles read" ON public.customer_credit_profiles;
DROP POLICY IF EXISTS "Scoped credit profiles write" ON public.customer_credit_profiles;
DROP POLICY IF EXISTS "Scoped credit logs read" ON public.credit_check_logs;
DROP POLICY IF EXISTS "Scoped ledger read" ON public.customer_ledger_entries;
DROP POLICY IF EXISTS "Receivables employee lookup" ON public.employees;

CREATE POLICY "Receivables employee lookup" ON public.employees
  FOR SELECT TO authenticated
  USING (public.can_view_all_customer_data());

CREATE POLICY "Scoped customers read" ON public.customers
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND (public.can_view_all_customer_data() OR salesperson_id = public.current_employee_id())
  );

CREATE POLICY "Scoped customers insert" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND (public.can_view_all_customer_data() OR salesperson_id = public.current_employee_id())
  );

CREATE POLICY "Scoped customers update" ON public.customers
  FOR UPDATE TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND (public.can_view_all_customer_data() OR salesperson_id = public.current_employee_id())
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND (public.can_view_all_customer_data() OR salesperson_id = public.current_employee_id())
  );

CREATE POLICY "Scoped customers delete" ON public.customers
  FOR DELETE TO authenticated
  USING (public.can_view_all_customer_data() AND public.has_permission('RECEIVABLES', 'WRITE'));

CREATE POLICY "Scoped invoices read" ON public.sales_invoices
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped invoices insert" ON public.sales_invoices
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped invoices update" ON public.sales_invoices
  FOR UPDATE TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND public.can_access_customer(customer_id)
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped invoice items read" ON public.sales_invoice_items
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND EXISTS (
      SELECT 1 FROM public.sales_invoices si
      WHERE si.id = sales_invoice_id AND public.can_access_customer(si.customer_id)
    )
  );

CREATE POLICY "Scoped invoice items write" ON public.sales_invoice_items
  FOR ALL TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND EXISTS (
      SELECT 1 FROM public.sales_invoices si
      WHERE si.id = sales_invoice_id AND public.can_access_customer(si.customer_id)
    )
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND EXISTS (
      SELECT 1 FROM public.sales_invoices si
      WHERE si.id = sales_invoice_id AND public.can_access_customer(si.customer_id)
    )
  );

CREATE POLICY "Scoped payments read" ON public.customer_payments
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('ACCOUNTING', 'READ') OR public.has_permission('SALES', 'READ'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped payments write" ON public.customer_payments
  FOR ALL TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND public.can_access_customer(customer_id)
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped allocations read" ON public.payment_allocations
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('ACCOUNTING', 'READ') OR public.has_permission('SALES', 'READ'))
    AND EXISTS (
      SELECT 1 FROM public.customer_payments cp
      WHERE cp.id = payment_id AND public.can_access_customer(cp.customer_id)
    )
  );

CREATE POLICY "Scoped allocations write" ON public.payment_allocations
  FOR ALL TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND EXISTS (
      SELECT 1 FROM public.customer_payments cp
      WHERE cp.id = payment_id AND public.can_access_customer(cp.customer_id)
    )
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE'))
    AND EXISTS (
      SELECT 1 FROM public.customer_payments cp
      WHERE cp.id = payment_id AND public.can_access_customer(cp.customer_id)
    )
    AND EXISTS (
      SELECT 1 FROM public.sales_invoices si
      WHERE si.id = invoice_id AND public.can_access_customer(si.customer_id)
    )
  );

CREATE POLICY "Scoped credit profiles read" ON public.customer_credit_profiles
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped credit profiles write" ON public.customer_credit_profiles
  FOR ALL TO authenticated
  USING (public.has_permission('RECEIVABLES', 'APPROVE') AND public.can_access_customer(customer_id))
  WITH CHECK (public.has_permission('RECEIVABLES', 'APPROVE') AND public.can_access_customer(customer_id));

CREATE POLICY "Scoped credit logs read" ON public.credit_check_logs
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped ledger read" ON public.customer_ledger_entries
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('ACCOUNTING', 'READ') OR public.has_permission('SALES', 'READ'))
    AND public.can_access_customer(customer_id)
  );

CREATE OR REPLACE VIEW public.customer_receivable_aging
WITH (security_invoker = true) AS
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

CREATE OR REPLACE FUNCTION public.ensure_customer_credit_profile(p_customer_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_customer_access(p_customer_id);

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

  PERFORM public.assert_customer_access(inv.customer_id);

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
  PERFORM public.assert_customer_access(p_customer_id);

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
  IF NOT public.can_view_all_customer_data() THEN
    RAISE EXCEPTION 'Chỉ kế toán hoặc quản trị viên được làm mới toàn bộ tuổi nợ';
  END IF;

  PERFORM set_config('app.receivables_workflow', 'on', true);

  UPDATE public.sales_invoices
  SET status = 'OVERDUE'
  WHERE status IN ('POSTED', 'PARTIALLY_PAID')
    AND due_date < current_date
    AND outstanding_amount > 0;
END;
$$;

GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_all_customer_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_customer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_customer_access(UUID) TO authenticated;
GRANT SELECT ON public.customer_receivable_aging TO authenticated;
