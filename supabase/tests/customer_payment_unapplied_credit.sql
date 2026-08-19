BEGIN;

DO $$
DECLARE
  v_test_user_id UUID := gen_random_uuid();
  v_admin_role_id UUID;
  v_customer_advance UUID := gen_random_uuid();
  v_customer_payments UUID := gen_random_uuid();
  v_customer_fifo UUID := gen_random_uuid();
  v_advance_payment UUID;
  v_retry_payment UUID;
  v_second_retry_payment UUID;
  v_partial_payment UUID;
  v_exact_payment UUID;
  v_over_payment UUID;
  v_fifo_payment UUID;
  v_invoice_a UUID := gen_random_uuid();
  v_invoice_b UUID := gen_random_uuid();
  v_invoice_c UUID := gen_random_uuid();
  v_invoice_d UUID := gen_random_uuid();
  v_invoice_e UUID := gen_random_uuid();
  v_allocated NUMERIC(18,2);
  v_count INTEGER;
  v_amount NUMERIC(18,2);
BEGIN
  SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'Admin' LIMIT 1;
  IF v_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Admin role is required for test';
  END IF;

  INSERT INTO auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    created_at,
    updated_at
  ) VALUES (
    v_test_user_id,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'customer-advance-test@example.invalid',
    'test',
    now(),
    now(),
    now()
  );

  INSERT INTO public.user_profiles (id, full_name, role_id, is_active)
  VALUES (v_test_user_id, 'Customer Advance Test', v_admin_role_id, true);

  PERFORM set_config('request.jwt.claim.sub', v_test_user_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  INSERT INTO public.customers (id, code, full_name, customer_type, credit_limit, payment_term_days, status)
  VALUES
    (v_customer_advance, 'CUS-ADVANCE', 'Advance Customer', 'CONG_TRINH', 0, 0, 'ACTIVE'),
    (v_customer_payments, 'CUS-PAYMENTS', 'Payment Cases Customer', 'CONG_TRINH', 0, 0, 'ACTIVE'),
    (v_customer_fifo, 'CUS-FIFO', 'FIFO Customer', 'CONG_TRINH', 0, 0, 'ACTIVE');

  v_advance_payment := public.record_customer_payment(
    v_customer_advance,
    1000,
    DATE '2026-08-19',
    'CASH',
    'ADV-ONLY',
    'advance only',
    'advance-only-key'
  );

  SELECT count(*) INTO v_count FROM public.payment_allocations WHERE payment_id = v_advance_payment;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Advance-only payment should not allocate without invoices';
  END IF;

  SELECT unapplied_amount INTO v_amount FROM public.customer_payments WHERE id = v_advance_payment;
  IF v_amount <> 1000 THEN
    RAISE EXCEPTION 'Advance-only payment did not keep unapplied amount';
  END IF;

  SELECT unapplied_credit_amount INTO v_amount
  FROM public.customer_credit_profiles
  WHERE customer_id = v_customer_advance;
  IF v_amount <> 1000 THEN
    RAISE EXCEPTION 'Customer profile did not keep advance balance';
  END IF;

  INSERT INTO public.sales_invoices (
    id, code, customer_id, invoice_date, due_date, total_before_tax, vat_amount, total_amount, paid_amount, outstanding_amount, status
  ) VALUES (
    v_invoice_a, 'SI-ADV-LATER', v_customer_advance, DATE '2026-08-20', DATE '2026-08-20', 600, 0, 600, 0, 600, 'POSTED'
  );

  v_allocated := public.apply_customer_unapplied_credit(v_customer_advance, v_invoice_a);
  IF v_allocated <> 600 THEN
    RAISE EXCEPTION 'Apply advance later allocated %, expected 600', v_allocated;
  END IF;

  SELECT outstanding_amount INTO v_amount FROM public.sales_invoices WHERE id = v_invoice_a;
  IF v_amount <> 0 THEN
    RAISE EXCEPTION 'Apply advance later did not close invoice';
  END IF;

  SELECT unapplied_amount INTO v_amount FROM public.customer_payments WHERE id = v_advance_payment;
  IF v_amount <> 400 THEN
    RAISE EXCEPTION 'Apply advance later did not reduce unapplied amount to 400';
  END IF;

  INSERT INTO public.sales_invoices (
    id, code, customer_id, invoice_date, due_date, total_before_tax, vat_amount, total_amount, paid_amount, outstanding_amount, status
  ) VALUES (
    v_invoice_b, 'SI-PARTIAL-EXACT', v_customer_payments, DATE '2026-08-19', DATE '2026-08-19', 1000, 0, 1000, 0, 1000, 'POSTED'
  );

  v_partial_payment := public.record_customer_payment(
    v_customer_payments,
    300,
    DATE '2026-08-19',
    'CASH',
    'PARTIAL',
    NULL,
    'partial-key'
  );

  SELECT paid_amount, outstanding_amount
  INTO v_allocated, v_amount
  FROM public.sales_invoices
  WHERE id = v_invoice_b;
  IF v_allocated <> 300 OR v_amount <> 700 THEN
    RAISE EXCEPTION 'Partial payment allocation is wrong';
  END IF;

  v_exact_payment := public.record_customer_payment(
    v_customer_payments,
    700,
    DATE '2026-08-19',
    'CASH',
    'EXACT',
    NULL,
    'exact-key'
  );

  SELECT status, outstanding_amount
  INTO STRICT v_count, v_amount
  FROM (
    SELECT CASE WHEN status = 'PAID' THEN 1 ELSE 0 END AS status, outstanding_amount
    FROM public.sales_invoices
    WHERE id = v_invoice_b
  ) closed_invoice;
  IF v_count <> 1 OR v_amount <> 0 THEN
    RAISE EXCEPTION 'Exact payment did not close invoice';
  END IF;

  v_retry_payment := public.record_customer_payment(
    v_customer_payments,
    111,
    DATE '2026-08-19',
    'CASH',
    'RETRY',
    NULL,
    'retry-key'
  );
  v_second_retry_payment := public.record_customer_payment(
    v_customer_payments,
    111,
    DATE '2026-08-19',
    'CASH',
    'RETRY',
    NULL,
    'retry-key'
  );

  IF v_retry_payment <> v_second_retry_payment THEN
    RAISE EXCEPTION 'Idempotent retry did not return the same payment id';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.customer_payments
  WHERE idempotency_key = 'retry-key';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Idempotent retry created duplicate payment rows';
  END IF;

  INSERT INTO public.sales_invoices (
    id, code, customer_id, invoice_date, due_date, total_before_tax, vat_amount, total_amount, paid_amount, outstanding_amount, status
  ) VALUES (
    v_invoice_c, 'SI-OVERPAYMENT', v_customer_payments, DATE '2026-08-21', DATE '2026-08-21', 500, 0, 500, 0, 500, 'POSTED'
  );

  v_over_payment := public.record_customer_payment(
    v_customer_payments,
    900,
    DATE '2026-08-21',
    'CASH',
    'OVER',
    NULL,
    'over-key'
  );

  SELECT unapplied_amount INTO v_amount FROM public.customer_payments WHERE id = v_over_payment;
  IF v_amount <> 400 THEN
    RAISE EXCEPTION 'Overpayment did not keep unapplied balance';
  END IF;

  PERFORM public.void_customer_payment(v_over_payment, 'test reversal');

  SELECT status, unapplied_amount
  INTO STRICT v_count, v_amount
  FROM (
    SELECT CASE WHEN status = 'VOID' THEN 1 ELSE 0 END AS status, unapplied_amount
    FROM public.customer_payments
    WHERE id = v_over_payment
  ) voided_payment;
  IF v_count <> 1 OR v_amount <> 0 THEN
    RAISE EXCEPTION 'Void payment did not clear unapplied amount';
  END IF;

  SELECT outstanding_amount INTO v_amount FROM public.sales_invoices WHERE id = v_invoice_c;
  IF v_amount <> 500 THEN
    RAISE EXCEPTION 'Void payment did not reverse invoice allocation';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.customer_ledger_entries
  WHERE payment_id = v_over_payment
    AND entry_type = 'ADJUSTMENT'
    AND debit_amount = 900;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Void payment did not create reversal ledger entry';
  END IF;

  INSERT INTO public.sales_invoices (
    id, code, customer_id, invoice_date, due_date, total_before_tax, vat_amount, total_amount, paid_amount, outstanding_amount, status
  ) VALUES
    (v_invoice_d, 'SI-FIFO-LATE', v_customer_fifo, DATE '2026-08-22', DATE '2026-08-30', 400, 0, 400, 0, 400, 'POSTED'),
    (v_invoice_e, 'SI-FIFO-EARLY', v_customer_fifo, DATE '2026-08-22', DATE '2026-08-25', 300, 0, 300, 0, 300, 'POSTED');

  v_fifo_payment := public.record_customer_payment(
    v_customer_fifo,
    500,
    DATE '2026-08-22',
    'CASH',
    'FIFO',
    NULL,
    'fifo-key'
  );

  SELECT paid_amount INTO v_amount FROM public.sales_invoices WHERE id = v_invoice_e;
  IF v_amount <> 300 THEN
    RAISE EXCEPTION 'FIFO did not close earlier due invoice first';
  END IF;

  SELECT paid_amount INTO v_amount FROM public.sales_invoices WHERE id = v_invoice_d;
  IF v_amount <> 200 THEN
    RAISE EXCEPTION 'FIFO did not apply remaining amount to later invoice';
  END IF;

  SET CONSTRAINTS payment_allocations_integrity_guard IMMEDIATE;
  BEGIN
    INSERT INTO public.payment_allocations(payment_id, invoice_id, allocated_amount)
    VALUES (v_fifo_payment, v_invoice_d, 1000)
    ON CONFLICT (payment_id, invoice_id)
    DO UPDATE SET allocated_amount = public.payment_allocations.allocated_amount + EXCLUDED.allocated_amount;
    RAISE EXCEPTION 'Over-allocation should fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Payment allocation exceeds received amount%' THEN
      RAISE;
    END IF;
  END;
  SET CONSTRAINTS payment_allocations_integrity_guard DEFERRED;

  SELECT count(*) INTO v_count
  FROM public.customer_payments cp
  LEFT JOIN (
    SELECT payment_id, round(COALESCE(SUM(allocated_amount), 0), 2) AS allocated_amount
    FROM public.payment_allocations
    GROUP BY payment_id
  ) alloc ON alloc.payment_id = cp.id
  WHERE cp.status = 'POSTED'
    AND abs(cp.amount - COALESCE(alloc.allocated_amount, 0) - cp.unapplied_amount) > 0.01;

  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Posted payment invariant failed';
  END IF;
END $$;

ROLLBACK;
