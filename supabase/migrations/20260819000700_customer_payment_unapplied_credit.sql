-- Track customer overpayments/advances as unapplied credit and keep payment allocation invariants.

ALTER TABLE public.customer_payments
  ADD COLUMN IF NOT EXISTS unapplied_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT,
  ADD COLUMN IF NOT EXISTS voided_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS voided_by UUID DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS void_note TEXT;

ALTER TABLE public.customer_credit_profiles
  ADD COLUMN IF NOT EXISTS invoice_outstanding_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unapplied_credit_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_receivable_amount NUMERIC(18,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_payments_unapplied_amount_check'
  ) THEN
    ALTER TABLE public.customer_payments
      ADD CONSTRAINT customer_payments_unapplied_amount_check CHECK (unapplied_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_credit_profiles_invoice_outstanding_check'
  ) THEN
    ALTER TABLE public.customer_credit_profiles
      ADD CONSTRAINT customer_credit_profiles_invoice_outstanding_check CHECK (invoice_outstanding_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'customer_credit_profiles_unapplied_credit_check'
  ) THEN
    ALTER TABLE public.customer_credit_profiles
      ADD CONSTRAINT customer_credit_profiles_unapplied_credit_check CHECK (unapplied_credit_amount >= 0);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.customer_ledger_entries
    WHERE payment_id IS NOT NULL
      AND entry_type = 'PAYMENT'
    GROUP BY payment_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Cannot add payment ledger uniqueness. Reconcile duplicate PAYMENT ledger rows by payment_id first.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payment_allocations pa
    JOIN public.customer_payments cp ON cp.id = pa.payment_id
    GROUP BY cp.id, cp.amount
    HAVING round(COALESCE(SUM(pa.allocated_amount), 0), 2) - cp.amount > 0.01
  ) THEN
    RAISE EXCEPTION
      'Cannot backfill unapplied customer payments. Some payments are allocated above their received amount.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS customer_payments_idempotency_key_unique_idx
  ON public.customer_payments(idempotency_key)
  WHERE idempotency_key IS NOT NULL AND idempotency_key <> '';

CREATE UNIQUE INDEX IF NOT EXISTS customer_ledger_entries_payment_unique_idx
  ON public.customer_ledger_entries(payment_id)
  WHERE payment_id IS NOT NULL AND entry_type = 'PAYMENT';

UPDATE public.customer_payments cp
SET unapplied_amount = CASE
  WHEN cp.status = 'POSTED' THEN round(cp.amount - COALESCE(alloc.allocated_amount, 0), 2)
  ELSE 0
END
FROM (
  SELECT payment_id, round(COALESCE(SUM(allocated_amount), 0), 2) AS allocated_amount
  FROM public.payment_allocations
  GROUP BY payment_id
) alloc
WHERE cp.id = alloc.payment_id;

UPDATE public.customer_payments cp
SET unapplied_amount = CASE WHEN cp.status = 'POSTED' THEN cp.amount ELSE 0 END
WHERE NOT EXISTS (
  SELECT 1 FROM public.payment_allocations pa WHERE pa.payment_id = cp.id
);

CREATE OR REPLACE FUNCTION public.assert_customer_payment_integrity(p_payment_id UUID, p_invoice_id UUID DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  payment_row public.customer_payments%ROWTYPE;
  allocated_total NUMERIC(18,2);
  invoice_row public.sales_invoices%ROWTYPE;
  invoice_allocated_total NUMERIC(18,2);
BEGIN
  IF p_payment_id IS NOT NULL THEN
    SELECT * INTO payment_row
    FROM public.customer_payments
    WHERE id = p_payment_id;

    IF FOUND THEN
      SELECT round(COALESCE(SUM(pa.allocated_amount), 0), 2)
      INTO allocated_total
      FROM public.payment_allocations pa
      WHERE pa.payment_id = payment_row.id;

      IF payment_row.status = 'POSTED' THEN
        IF allocated_total - payment_row.amount > 0.01 THEN
          RAISE EXCEPTION 'Payment allocation exceeds received amount for payment %', payment_row.code;
        END IF;

        IF abs(payment_row.amount - allocated_total - payment_row.unapplied_amount) > 0.01 THEN
          RAISE EXCEPTION 'Payment amount must equal allocated plus unapplied amount for payment %', payment_row.code;
        END IF;
      ELSIF payment_row.unapplied_amount <> 0 THEN
        RAISE EXCEPTION 'Voided payments cannot keep unapplied credit for payment %', payment_row.code;
      END IF;
    END IF;
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT * INTO invoice_row
    FROM public.sales_invoices
    WHERE id = p_invoice_id;

    IF FOUND THEN
      SELECT round(COALESCE(SUM(pa.allocated_amount), 0), 2)
      INTO invoice_allocated_total
      FROM public.payment_allocations pa
      JOIN public.customer_payments cp ON cp.id = pa.payment_id
      WHERE pa.invoice_id = invoice_row.id
        AND cp.status = 'POSTED';

      IF invoice_allocated_total - invoice_row.total_amount > 0.01 THEN
        RAISE EXCEPTION 'Invoice allocations exceed invoice total for invoice %', invoice_row.code;
      END IF;

      IF abs(invoice_allocated_total - invoice_row.paid_amount) > 0.01 THEN
        RAISE EXCEPTION 'Invoice paid amount does not match posted payment allocations for invoice %', invoice_row.code;
      END IF;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_customer_payment_integrity_from_payment_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  PERFORM public.assert_customer_payment_integrity(COALESCE(NEW.id, OLD.id), NULL);
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_customer_payment_integrity_from_allocation_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  target_payment_id UUID;
  target_invoice_id UUID;
BEGIN
  target_payment_id := COALESCE(NEW.payment_id, OLD.payment_id);
  target_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
  PERFORM public.assert_customer_payment_integrity(target_payment_id, target_invoice_id);
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS customer_payments_integrity_guard ON public.customer_payments;
CREATE CONSTRAINT TRIGGER customer_payments_integrity_guard
  AFTER INSERT OR UPDATE OF amount, unapplied_amount, status ON public.customer_payments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.assert_customer_payment_integrity_from_payment_trigger();

DROP TRIGGER IF EXISTS payment_allocations_integrity_guard ON public.payment_allocations;
CREATE CONSTRAINT TRIGGER payment_allocations_integrity_guard
  AFTER INSERT OR UPDATE OR DELETE ON public.payment_allocations
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.assert_customer_payment_integrity_from_allocation_trigger();

CREATE OR REPLACE FUNCTION public.prevent_direct_customer_debt_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.receivables_workflow', true) IS DISTINCT FROM 'on'
    AND (
      NEW.current_debt IS DISTINCT FROM OLD.current_debt
      OR NEW.invoice_outstanding_amount IS DISTINCT FROM OLD.invoice_outstanding_amount
      OR NEW.unapplied_credit_amount IS DISTINCT FROM OLD.unapplied_credit_amount
      OR NEW.net_receivable_amount IS DISTINCT FROM OLD.net_receivable_amount
    )
  THEN
    RAISE EXCEPTION 'Customer receivable balances can only be changed by receivable workflow actions';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_direct_customer_payment_balance_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.receivables_workflow', true) IS DISTINCT FROM 'on'
    AND (
      NEW.customer_id IS DISTINCT FROM OLD.customer_id
      OR NEW.amount IS DISTINCT FROM OLD.amount
      OR NEW.unapplied_amount IS DISTINCT FROM OLD.unapplied_amount
      OR NEW.status IS DISTINCT FROM OLD.status
      OR NEW.voided_at IS DISTINCT FROM OLD.voided_at
      OR NEW.voided_by IS DISTINCT FROM OLD.voided_by
      OR NEW.void_note IS DISTINCT FROM OLD.void_note
    )
  THEN
    RAISE EXCEPTION 'Customer payment balances can only be changed by receivable workflow actions';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS customer_payments_balance_guard ON public.customer_payments;
CREATE TRIGGER customer_payments_balance_guard
  BEFORE UPDATE ON public.customer_payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_customer_payment_balance_change();

CREATE OR REPLACE FUNCTION public.recalculate_customer_receivable(p_customer_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  invoice_outstanding NUMERIC(18,2);
  unapplied_credit NUMERIC(18,2);
  net_receivable NUMERIC(18,2);
BEGIN
  SELECT round(COALESCE(SUM(outstanding_amount), 0), 2)
  INTO invoice_outstanding
  FROM public.sales_invoices
  WHERE customer_id = p_customer_id
    AND status IN ('POSTED', 'PARTIALLY_PAID', 'OVERDUE');

  SELECT round(COALESCE(SUM(unapplied_amount), 0), 2)
  INTO unapplied_credit
  FROM public.customer_payments
  WHERE customer_id = p_customer_id
    AND status = 'POSTED';

  net_receivable := round(invoice_outstanding - unapplied_credit, 2);

  PERFORM public.ensure_customer_credit_profile(p_customer_id);
  PERFORM set_config('app.receivables_workflow', 'on', true);

  UPDATE public.customer_credit_profiles
  SET invoice_outstanding_amount = invoice_outstanding,
      unapplied_credit_amount = unapplied_credit,
      net_receivable_amount = net_receivable,
      current_debt = GREATEST(net_receivable, 0),
      updated_at = now()
  WHERE customer_id = p_customer_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_customer_payment_unapplied_to_invoices(
  p_payment_id UUID,
  p_invoice_id UUID DEFAULT NULL
)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  payment_row public.customer_payments%ROWTYPE;
  invoice_row RECORD;
  allocation_amount NUMERIC(18,2);
  allocated_total NUMERIC(18,2) := 0;
BEGIN
  SELECT * INTO payment_row
  FROM public.customer_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND OR payment_row.status <> 'POSTED' OR payment_row.unapplied_amount <= 0 THEN
    RETURN 0;
  END IF;

  FOR invoice_row IN
    SELECT *
    FROM public.sales_invoices
    WHERE customer_id = payment_row.customer_id
      AND status IN ('POSTED', 'PARTIALLY_PAID', 'OVERDUE')
      AND outstanding_amount > 0
      AND (p_invoice_id IS NULL OR id = p_invoice_id)
    ORDER BY due_date NULLS LAST, invoice_date, id
    FOR UPDATE
  LOOP
    EXIT WHEN payment_row.unapplied_amount <= 0;

    allocation_amount := LEAST(payment_row.unapplied_amount, invoice_row.outstanding_amount);

    INSERT INTO public.payment_allocations(payment_id, invoice_id, allocated_amount)
    VALUES (payment_row.id, invoice_row.id, allocation_amount)
    ON CONFLICT (payment_id, invoice_id)
    DO UPDATE SET allocated_amount = public.payment_allocations.allocated_amount + EXCLUDED.allocated_amount;

    UPDATE public.sales_invoices
    SET paid_amount = paid_amount + allocation_amount,
        outstanding_amount = outstanding_amount - allocation_amount,
        status = CASE
          WHEN outstanding_amount - allocation_amount <= 0.01 THEN 'PAID'
          ELSE 'PARTIALLY_PAID'
        END
    WHERE id = invoice_row.id;

    UPDATE public.customer_payments
    SET unapplied_amount = unapplied_amount - allocation_amount
    WHERE id = payment_row.id
    RETURNING * INTO payment_row;

    allocated_total := allocated_total + allocation_amount;
  END LOOP;

  RETURN round(allocated_total, 2);
END;
$$;

REVOKE ALL ON FUNCTION public.assert_customer_payment_integrity(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assert_customer_payment_integrity_from_payment_trigger() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assert_customer_payment_integrity_from_allocation_trigger() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_customer_payment_unapplied_to_invoices(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prevent_direct_customer_payment_balance_change() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.apply_customer_unapplied_credit(
  p_customer_id UUID,
  p_invoice_id UUID DEFAULT NULL
)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  payment_row RECORD;
  allocated_total NUMERIC(18,2) := 0;
BEGIN
  PERFORM public.assert_receivables_write_permission();
  PERFORM public.assert_customer_access(p_customer_id);

  IF p_invoice_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.sales_invoices si
    WHERE si.id = p_invoice_id
      AND si.customer_id = p_customer_id
  ) THEN
    RAISE EXCEPTION 'Invoice does not belong to customer';
  END IF;

  PERFORM set_config('app.receivables_workflow', 'on', true);

  FOR payment_row IN
    SELECT id
    FROM public.customer_payments
    WHERE customer_id = p_customer_id
      AND status = 'POSTED'
      AND unapplied_amount > 0
    ORDER BY payment_date, created_at, id
    FOR UPDATE
  LOOP
    allocated_total := allocated_total + public.apply_customer_payment_unapplied_to_invoices(payment_row.id, p_invoice_id);

    IF p_invoice_id IS NOT NULL AND NOT EXISTS (
      SELECT 1
      FROM public.sales_invoices si
      WHERE si.id = p_invoice_id
        AND si.outstanding_amount > 0
    ) THEN
      EXIT;
    END IF;
  END LOOP;

  PERFORM public.recalculate_customer_receivable(p_customer_id);
  RETURN round(allocated_total, 2);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_customer_payment(
  p_customer_id UUID,
  p_amount NUMERIC,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_payment_method TEXT DEFAULT 'CASH',
  p_reference_no TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  payment_id UUID;
  normalized_key TEXT := NULLIF(btrim(p_idempotency_key), '');
  existing_payment public.customer_payments%ROWTYPE;
  ledger_id UUID;
BEGIN
  PERFORM public.assert_receivables_write_permission();
  PERFORM public.assert_customer_access(p_customer_id);

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than 0';
  END IF;

  IF normalized_key IS NOT NULL THEN
    SELECT * INTO existing_payment
    FROM public.customer_payments
    WHERE idempotency_key = normalized_key
    FOR UPDATE;

    IF FOUND THEN
      IF existing_payment.customer_id <> p_customer_id
         OR abs(existing_payment.amount - p_amount) > 0.01
         OR existing_payment.payment_date <> p_payment_date
         OR existing_payment.payment_method <> p_payment_method
         OR existing_payment.reference_no IS DISTINCT FROM p_reference_no
         OR existing_payment.note IS DISTINCT FROM p_note THEN
        RAISE EXCEPTION 'Idempotency key is already used by a different customer payment';
      END IF;

      RETURN existing_payment.id;
    END IF;
  END IF;

  INSERT INTO public.customer_payments (
    code,
    customer_id,
    payment_date,
    payment_method,
    amount,
    unapplied_amount,
    reference_no,
    note,
    idempotency_key
  ) VALUES (
    'CP-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6)),
    p_customer_id,
    p_payment_date,
    p_payment_method,
    p_amount,
    p_amount,
    p_reference_no,
    p_note,
    normalized_key
  )
  RETURNING id INTO payment_id;

  PERFORM set_config('app.receivables_workflow', 'on', true);
  PERFORM public.apply_customer_payment_unapplied_to_invoices(payment_id);

  INSERT INTO public.customer_ledger_entries (customer_id, payment_id, entry_type, credit_amount, entry_date, note)
  VALUES (p_customer_id, payment_id, 'PAYMENT', p_amount, p_payment_date, COALESCE(p_note, 'Ghi nhận thu tiền khách'))
  ON CONFLICT (payment_id)
    WHERE payment_id IS NOT NULL AND entry_type = 'PAYMENT'
  DO NOTHING
  RETURNING id INTO ledger_id;

  IF ledger_id IS NULL THEN
    RAISE EXCEPTION 'Customer payment already has a payment ledger entry';
  END IF;

  PERFORM public.recalculate_customer_receivable(p_customer_id);
  RETURN payment_id;
EXCEPTION WHEN unique_violation THEN
  IF normalized_key IS NOT NULL THEN
    SELECT * INTO existing_payment
    FROM public.customer_payments
    WHERE idempotency_key = normalized_key
    FOR UPDATE;

    IF FOUND THEN
      IF existing_payment.customer_id <> p_customer_id
         OR abs(existing_payment.amount - p_amount) > 0.01
         OR existing_payment.payment_date <> p_payment_date
         OR existing_payment.payment_method <> p_payment_method
         OR existing_payment.reference_no IS DISTINCT FROM p_reference_no
         OR existing_payment.note IS DISTINCT FROM p_note THEN
        RAISE EXCEPTION 'Idempotency key is already used by a different customer payment';
      END IF;

      RETURN existing_payment.id;
    END IF;
  END IF;
  RAISE;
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
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
BEGIN
  RETURN public.record_customer_payment(
    p_customer_id,
    p_amount,
    p_payment_date,
    p_payment_method,
    p_reference_no,
    p_note,
    NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.void_customer_payment(
  p_payment_id UUID,
  p_note TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  payment_row public.customer_payments%ROWTYPE;
  allocation_row RECORD;
BEGIN
  PERFORM public.assert_receivables_write_permission();

  SELECT * INTO payment_row
  FROM public.customer_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer payment not found';
  END IF;

  PERFORM public.assert_customer_access(payment_row.customer_id);

  IF payment_row.status = 'VOID' THEN
    RETURN;
  END IF;

  PERFORM set_config('app.receivables_workflow', 'on', true);

  FOR allocation_row IN
    SELECT pa.*, si.due_date
    FROM public.payment_allocations pa
    JOIN public.sales_invoices si ON si.id = pa.invoice_id
    WHERE pa.payment_id = payment_row.id
    FOR UPDATE OF pa, si
  LOOP
    UPDATE public.sales_invoices
    SET paid_amount = paid_amount - allocation_row.allocated_amount,
        outstanding_amount = outstanding_amount + allocation_row.allocated_amount,
        status = CASE
          WHEN paid_amount - allocation_row.allocated_amount <= 0.01
            THEN CASE WHEN allocation_row.due_date < current_date THEN 'OVERDUE' ELSE 'POSTED' END
          ELSE 'PARTIALLY_PAID'
        END
    WHERE id = allocation_row.invoice_id;
  END LOOP;

  UPDATE public.customer_payments
  SET status = 'VOID',
      unapplied_amount = 0,
      voided_at = now(),
      voided_by = auth.uid(),
      void_note = p_note
  WHERE id = payment_row.id;

  INSERT INTO public.customer_ledger_entries (customer_id, payment_id, entry_type, debit_amount, entry_date, note)
  VALUES (
    payment_row.customer_id,
    payment_row.id,
    'ADJUSTMENT',
    payment_row.amount,
    CURRENT_DATE,
    COALESCE(p_note, 'Reverse customer payment ' || payment_row.code)
  );

  PERFORM public.recalculate_customer_receivable(payment_row.customer_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.post_sales_invoice(p_invoice_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  inv public.sales_invoices%ROWTYPE;
  profile public.customer_credit_profiles%ROWTYPE;
  computed_before_tax NUMERIC(18,2);
  computed_vat_amount NUMERIC(18,2);
  computed_total NUMERIC(18,2);
  projected_debt NUMERIC(18,2);
  check_result TEXT;
  vat_id UUID;
  ledger_id UUID;
BEGIN
  PERFORM public.assert_receivables_write_permission();

  SELECT * INTO inv
  FROM public.sales_invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales invoice not found';
  END IF;

  PERFORM public.assert_customer_access(inv.customer_id);

  IF inv.status IN ('POSTED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE') THEN
    IF COALESCE(inv.vat_amount, 0) > 0 AND inv.vat_invoice_id IS NULL THEN
      PERFORM public.ensure_sales_invoice_vat_output(inv.id);
    ELSIF COALESCE(inv.vat_amount, 0) <= 0 AND inv.vat_invoice_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.vat_invoices vi
      WHERE vi.id = inv.vat_invoice_id
        AND vi.invoice_type = 'OUTPUT'
        AND vi.symbol = 'OUTPUT'
        AND vi.invoice_no = inv.code
        AND vi.customer_id = inv.customer_id
        AND vi.vat_amount = 0
        AND vi.note = 'Auto-created from sales invoice ' || inv.code
    ) THEN
      UPDATE public.sales_invoices
      SET vat_invoice_id = NULL
      WHERE id = inv.id;
    END IF;

    PERFORM public.apply_customer_unapplied_credit(inv.customer_id, inv.id);
    RETURN;
  END IF;

  IF inv.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Sales invoice is not in draft status';
  END IF;

  IF inv.delivery_order_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.delivery_orders d
    WHERE d.id = inv.delivery_order_id
      AND d.status = 'POSTED'
  ) THEN
    RAISE EXCEPTION 'Sales invoice must be created from a posted delivery order';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.sales_invoice_items WHERE sales_invoice_id = inv.id) THEN
    RAISE EXCEPTION 'Sales invoice must have at least one item';
  END IF;

  SELECT
    round(COALESCE(SUM(line_amount), 0), 2),
    round(COALESCE(SUM(line_amount * vat_rate / 100), 0), 2),
    round(COALESCE(SUM(line_amount + line_amount * vat_rate / 100), 0), 2)
  INTO computed_before_tax, computed_vat_amount, computed_total
  FROM public.sales_invoice_items
  WHERE sales_invoice_id = inv.id;

  IF computed_total <= 0
     OR abs(computed_before_tax - inv.total_before_tax) > 0.01
     OR abs(computed_vat_amount - inv.vat_amount) > 0.01
     OR abs(computed_total - inv.total_amount) > 0.01 THEN
    RAISE EXCEPTION 'Sales invoice total does not match detail lines';
  END IF;

  PERFORM public.ensure_customer_credit_profile(inv.customer_id);
  SELECT * INTO profile
  FROM public.customer_credit_profiles
  WHERE customer_id = inv.customer_id
  FOR UPDATE;

  projected_debt := GREATEST(profile.net_receivable_amount, profile.current_debt, 0) + inv.total_amount;

  IF profile.blocked OR (profile.credit_limit > 0 AND projected_debt > profile.credit_limit) THEN
    check_result := CASE WHEN profile.blocked THEN 'BLOCKED' ELSE 'WARNING' END;
    INSERT INTO public.credit_check_logs (
      customer_id,
      sales_order_id,
      sales_invoice_id,
      current_debt,
      new_order_amount,
      projected_debt,
      credit_limit,
      result,
      note
    ) VALUES (
      inv.customer_id,
      inv.sales_order_id,
      inv.id,
      GREATEST(profile.net_receivable_amount, profile.current_debt, 0),
      inv.total_amount,
      projected_debt,
      profile.credit_limit,
      check_result,
      'Invoice failed credit check during receivable posting'
    );
    RAISE EXCEPTION 'Customer is blocked or over credit limit';
  END IF;

  vat_id := public.ensure_sales_invoice_vat_output(inv.id);

  PERFORM set_config('app.receivables_workflow', 'on', true);

  UPDATE public.sales_invoices
  SET status = 'POSTED',
      due_date = COALESCE(inv.due_date, inv.invoice_date + profile.payment_term_days),
      posted_at = now(),
      vat_invoice_id = vat_id
  WHERE id = inv.id;

  INSERT INTO public.customer_ledger_entries (
    customer_id,
    sales_invoice_id,
    entry_type,
    debit_amount,
    entry_date,
    note
  ) VALUES (
    inv.customer_id,
    inv.id,
    'INVOICE',
    inv.total_amount,
    inv.invoice_date,
    'Receivable from sales invoice ' || inv.code
  )
  ON CONFLICT (sales_invoice_id)
    WHERE sales_invoice_id IS NOT NULL AND entry_type = 'INVOICE'
  DO NOTHING
  RETURNING id INTO ledger_id;

  IF ledger_id IS NULL THEN
    RAISE EXCEPTION 'Sales invoice % already has an invoice ledger entry', inv.code;
  END IF;

  UPDATE public.customer_credit_profiles
  SET current_debt = current_debt + inv.total_amount
  WHERE customer_id = inv.customer_id;

  INSERT INTO public.credit_check_logs (
    customer_id,
    sales_order_id,
    sales_invoice_id,
    current_debt,
    new_order_amount,
    projected_debt,
    credit_limit,
    result
  ) VALUES (
    inv.customer_id,
    inv.sales_order_id,
    inv.id,
    GREATEST(profile.net_receivable_amount, profile.current_debt, 0),
    inv.total_amount,
    projected_debt,
    profile.credit_limit,
    'PASS'
  );

  PERFORM public.apply_customer_unapplied_credit(inv.customer_id, inv.id);
END;
$$;

CREATE OR REPLACE VIEW public.customer_receivable_aging
WITH (security_invoker = true) AS
WITH invoice_totals AS (
  SELECT
    si.customer_id,
    COALESCE(SUM(si.outstanding_amount), 0) AS invoice_outstanding,
    COALESCE(SUM(si.outstanding_amount) FILTER (WHERE si.due_date >= current_date OR si.due_date IS NULL), 0) AS not_due,
    COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date BETWEEN 1 AND 30), 0) AS due_1_30,
    COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date BETWEEN 31 AND 60), 0) AS due_31_60,
    COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date BETWEEN 61 AND 90), 0) AS due_61_90,
    COALESCE(SUM(si.outstanding_amount) FILTER (WHERE current_date - si.due_date > 90), 0) AS due_over_90,
    MAX(si.due_date) FILTER (WHERE si.outstanding_amount > 0) AS latest_due_date
  FROM public.sales_invoices si
  WHERE si.status IN ('POSTED', 'PARTIALLY_PAID', 'OVERDUE')
  GROUP BY si.customer_id
),
credit_totals AS (
  SELECT
    cp.customer_id,
    COALESCE(SUM(cp.unapplied_amount), 0) AS unapplied_credit_amount
  FROM public.customer_payments cp
  WHERE cp.status = 'POSTED'
  GROUP BY cp.customer_id
)
SELECT
  c.id AS customer_id,
  COALESCE(c.code, c.id::text) AS customer_code,
  c.full_name AS customer_name,
  COALESCE(ccp.credit_limit, c.credit_limit, c.debt_limit, 0) AS credit_limit,
  GREATEST(COALESCE(it.invoice_outstanding, 0) - COALESCE(ct.unapplied_credit_amount, 0), 0) AS total_debt,
  COALESCE(it.not_due, 0) AS not_due,
  COALESCE(it.due_1_30, 0) AS due_1_30,
  COALESCE(it.due_31_60, 0) AS due_31_60,
  COALESCE(it.due_61_90, 0) AS due_61_90,
  COALESCE(it.due_over_90, 0) AS due_over_90,
  it.latest_due_date,
  COALESCE(it.invoice_outstanding, 0) AS invoice_outstanding_amount,
  COALESCE(ct.unapplied_credit_amount, 0) AS unapplied_credit_amount,
  COALESCE(it.invoice_outstanding, 0) - COALESCE(ct.unapplied_credit_amount, 0) AS net_receivable_amount
FROM public.customers c
LEFT JOIN public.customer_credit_profiles ccp ON ccp.customer_id = c.id
LEFT JOIN invoice_totals it ON it.customer_id = c.id
LEFT JOIN credit_totals ct ON ct.customer_id = c.id
WHERE COALESCE(it.invoice_outstanding, 0) <> 0
   OR COALESCE(ct.unapplied_credit_amount, 0) <> 0;

DO $$
DECLARE
  payment_count INTEGER;
  total_received NUMERIC(18,2);
  total_allocated NUMERIC(18,2);
  total_unapplied NUMERIC(18,2);
  mismatch_count INTEGER;
  customer_row RECORD;
BEGIN
  SELECT
    count(*),
    round(COALESCE(SUM(cp.amount), 0), 2),
    round(COALESCE(SUM(alloc.allocated_amount), 0), 2),
    round(COALESCE(SUM(cp.unapplied_amount), 0), 2),
    count(*) FILTER (WHERE abs(cp.amount - COALESCE(alloc.allocated_amount, 0) - cp.unapplied_amount) > 0.01)
  INTO payment_count, total_received, total_allocated, total_unapplied, mismatch_count
  FROM public.customer_payments cp
  LEFT JOIN (
    SELECT pa.payment_id, round(COALESCE(SUM(pa.allocated_amount), 0), 2) AS allocated_amount
    FROM public.payment_allocations pa
    GROUP BY pa.payment_id
  ) alloc ON alloc.payment_id = cp.id
  WHERE cp.status = 'POSTED';

  FOR customer_row IN SELECT id FROM public.customers LOOP
    PERFORM public.recalculate_customer_receivable(customer_row.id);
  END LOOP;

  RAISE NOTICE 'Customer payment unapplied backfill: posted_payments=%, total_received=%, total_allocated=%, total_unapplied=%, payment_mismatches=%',
    payment_count, total_received, total_allocated, total_unapplied, mismatch_count;
END $$;

GRANT EXECUTE ON FUNCTION public.record_customer_payment(UUID, NUMERIC, DATE, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_customer_payment(UUID, NUMERIC, DATE, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_customer_unapplied_credit(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.void_customer_payment(UUID, TEXT) TO authenticated;
GRANT SELECT ON public.customer_receivable_aging TO authenticated;

COMMENT ON COLUMN public.customer_payments.unapplied_amount IS
  'Received amount not yet allocated to Sales Invoices. For POSTED payments: amount = allocations + unapplied_amount.';

COMMENT ON COLUMN public.customer_payments.idempotency_key IS
  'Optional caller-provided key preventing duplicate payment creation on retries.';

COMMENT ON FUNCTION public.apply_customer_unapplied_credit(UUID, UUID) IS
  'Allocates existing posted customer unapplied credit to open invoices using FIFO payment order and invoice due-date order.';

/*
Payment and advance reconciliation:

SELECT
  cp.id,
  cp.code,
  cp.customer_id,
  cp.status,
  cp.amount AS total_received,
  round(COALESCE(SUM(pa.allocated_amount), 0), 2) AS total_allocated,
  cp.unapplied_amount,
  round(cp.amount - COALESCE(SUM(pa.allocated_amount), 0) - cp.unapplied_amount, 2) AS payment_delta
FROM public.customer_payments cp
LEFT JOIN public.payment_allocations pa ON pa.payment_id = cp.id
WHERE cp.status = 'POSTED'
GROUP BY cp.id
HAVING abs(cp.amount - COALESCE(SUM(pa.allocated_amount), 0) - cp.unapplied_amount) > 0.01;

SELECT
  c.id AS customer_id,
  c.full_name,
  round(COALESCE(SUM(cp.amount), 0), 2) AS total_received,
  round(COALESCE(SUM(alloc.allocated_amount), 0), 2) AS total_allocated,
  round(COALESCE(SUM(cp.unapplied_amount), 0), 2) AS total_unapplied,
  round(COALESCE(si.invoice_outstanding, 0), 2) AS invoice_outstanding,
  round(COALESCE(si.invoice_outstanding, 0) - COALESCE(SUM(cp.unapplied_amount), 0), 2) AS net_receivable
FROM public.customers c
LEFT JOIN public.customer_payments cp ON cp.customer_id = c.id AND cp.status = 'POSTED'
LEFT JOIN (
  SELECT payment_id, SUM(allocated_amount) AS allocated_amount
  FROM public.payment_allocations
  GROUP BY payment_id
) alloc ON alloc.payment_id = cp.id
LEFT JOIN (
  SELECT customer_id, SUM(outstanding_amount) AS invoice_outstanding
  FROM public.sales_invoices
  WHERE status IN ('POSTED', 'PARTIALLY_PAID', 'OVERDUE')
  GROUP BY customer_id
) si ON si.customer_id = c.id
GROUP BY c.id, c.full_name, si.invoice_outstanding
HAVING COALESCE(SUM(cp.unapplied_amount), 0) > 0
    OR COALESCE(si.invoice_outstanding, 0) - COALESCE(SUM(cp.unapplied_amount), 0) < 0;
*/
