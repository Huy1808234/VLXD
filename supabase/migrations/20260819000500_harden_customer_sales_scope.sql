-- Harden customer data scope.
-- Sales users may only access customers assigned to their linked employee.
-- Only Admin and KeToan can see customer data across all salespeople.

CREATE INDEX IF NOT EXISTS customers_salesperson_id_idx
  ON public.customers(salesperson_id);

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
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    JOIN public.roles r ON r.id = up.role_id
    WHERE up.id = auth.uid()
      AND up.is_active = true
      AND r.name IN ('Admin', 'KeToan')
  );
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
    RAISE EXCEPTION 'You can only access customers assigned to your employee profile';
  END IF;
END;
$$;

DROP POLICY IF EXISTS "Receivables read customers" ON public.customers;
DROP POLICY IF EXISTS "Receivables write customers" ON public.customers;
DROP POLICY IF EXISTS "Scoped customers read" ON public.customers;
DROP POLICY IF EXISTS "Scoped customers insert" ON public.customers;
DROP POLICY IF EXISTS "Scoped customers update" ON public.customers;
DROP POLICY IF EXISTS "Scoped customers delete" ON public.customers;
DROP POLICY IF EXISTS "Receivables employee lookup" ON public.employees;

CREATE POLICY "Receivables employee lookup" ON public.employees
  FOR SELECT TO authenticated
  USING (public.can_view_all_customer_data());

CREATE POLICY "Scoped customers read" ON public.customers
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND (
      public.can_view_all_customer_data()
      OR (salesperson_id IS NOT NULL AND salesperson_id = public.current_employee_id())
    )
  );

CREATE POLICY "Scoped customers insert" ON public.customers
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND (
      public.can_view_all_customer_data()
      OR (salesperson_id IS NOT NULL AND salesperson_id = public.current_employee_id())
    )
  );

CREATE POLICY "Scoped customers update" ON public.customers
  FOR UPDATE TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND (
      public.can_view_all_customer_data()
      OR (salesperson_id IS NOT NULL AND salesperson_id = public.current_employee_id())
    )
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('SALES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND (
      public.can_view_all_customer_data()
      OR (salesperson_id IS NOT NULL AND salesperson_id = public.current_employee_id())
    )
  );

CREATE POLICY "Scoped customers delete" ON public.customers
  FOR DELETE TO authenticated
  USING (
    public.can_view_all_customer_data()
    AND (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
  );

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

CREATE POLICY "Scoped invoices read" ON public.sales_invoices
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'READ') OR public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped invoices insert" ON public.sales_invoices
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND public.can_access_customer(customer_id)
  );

CREATE POLICY "Scoped invoices update" ON public.sales_invoices
  FOR UPDATE TO authenticated
  USING (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND public.can_access_customer(customer_id)
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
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
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND EXISTS (
      SELECT 1 FROM public.sales_invoices si
      WHERE si.id = sales_invoice_id AND public.can_access_customer(si.customer_id)
    )
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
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
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND public.can_access_customer(customer_id)
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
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
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND EXISTS (
      SELECT 1 FROM public.customer_payments cp
      WHERE cp.id = payment_id AND public.can_access_customer(cp.customer_id)
    )
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE'))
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
  USING (
    (public.has_permission('RECEIVABLES', 'APPROVE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND public.can_access_customer(customer_id)
  )
  WITH CHECK (
    (public.has_permission('RECEIVABLES', 'APPROVE') OR public.has_permission('ACCOUNTING', 'WRITE'))
    AND public.can_access_customer(customer_id)
  );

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

GRANT EXECUTE ON FUNCTION public.current_employee_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_all_customer_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_customer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_customer_access(UUID) TO authenticated;
GRANT SELECT ON public.customer_receivable_aging TO authenticated;
