BEGIN;

DO $$
DECLARE
  v_test_user_id UUID := gen_random_uuid();
  v_admin_role_id UUID;
  v_customer_id UUID := gen_random_uuid();
  v_warehouse_id UUID := gen_random_uuid();
  v_vat_product_id UUID := gen_random_uuid();
  v_no_vat_product_id UUID := gen_random_uuid();
  v_sales_order_id UUID := gen_random_uuid();
  v_vat_delivery_id UUID := gen_random_uuid();
  v_no_vat_delivery_id UUID := gen_random_uuid();
  v_conflict_delivery_id UUID := gen_random_uuid();
  v_vat_invoice_id UUID := gen_random_uuid();
  v_no_vat_invoice_id UUID := gen_random_uuid();
  v_conflict_invoice_id UUID := gen_random_uuid();
  v_linked_vat_id UUID;
  v_first_debt NUMERIC(18,2);
  v_second_debt NUMERIC(18,2);
  v_vat_count INTEGER;
  v_item_count INTEGER;
  v_ledger_count INTEGER;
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
    'sales-vat-output-test@example.invalid',
    'test',
    now(),
    now(),
    now()
  );

  INSERT INTO public.user_profiles (id, full_name, role_id, is_active)
  VALUES (v_test_user_id, 'Sales VAT Output Test', v_admin_role_id, true);

  PERFORM set_config('request.jwt.claim.sub', v_test_user_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  INSERT INTO public.customers (id, code, full_name, tax_code, customer_type, credit_limit, payment_term_days, status)
  VALUES (v_customer_id, 'CUS-VAT-TEST', 'VAT Output Test Customer', '0312345678', 'CONG_TRINH', 0, 15, 'ACTIVE');

  INSERT INTO public.warehouses (id, name)
  VALUES (v_warehouse_id, 'VAT Output Test Warehouse');

  INSERT INTO public.products (id, name, unit, retail_price, vat_rate)
  VALUES
    (v_vat_product_id, 'VAT Output Test Product', 'bag', 100, 10),
    (v_no_vat_product_id, 'No VAT Test Product', 'bag', 50, 0);

  INSERT INTO public.sales_orders (id, code, customer_id, order_date, reserved_warehouse_id, status, total_before_tax, vat_amount, total_amount)
  VALUES (v_sales_order_id, 'SO-VAT-TEST', v_customer_id, DATE '2026-08-19', v_warehouse_id, 'DELIVERED', 250, 20, 270);

  INSERT INTO public.delivery_orders (id, code, sales_order_id, warehouse_id, delivery_date, status, posted_at)
  VALUES
    (v_vat_delivery_id, 'DO-VAT-TEST', v_sales_order_id, v_warehouse_id, DATE '2026-08-19', 'POSTED', now()),
    (v_no_vat_delivery_id, 'DO-NOVAT-TEST', v_sales_order_id, v_warehouse_id, DATE '2026-08-19', 'POSTED', now()),
    (v_conflict_delivery_id, 'DO-CONFLICT-TEST', v_sales_order_id, v_warehouse_id, DATE '2026-08-19', 'POSTED', now());

  INSERT INTO public.sales_invoices (id, code, customer_id, sales_order_id, delivery_order_id, invoice_date)
  VALUES (v_vat_invoice_id, 'SI-VAT-TEST', v_customer_id, v_sales_order_id, v_vat_delivery_id, DATE '2026-08-19');

  INSERT INTO public.sales_invoice_items (sales_invoice_id, product_id, quantity, unit_price, vat_rate, line_amount)
  VALUES (v_vat_invoice_id, v_vat_product_id, 2, 100, 10, 200);

  PERFORM public.post_sales_invoice(v_vat_invoice_id);

  SELECT si.vat_invoice_id INTO v_linked_vat_id FROM public.sales_invoices si WHERE si.id = v_vat_invoice_id;
  IF v_linked_vat_id IS NULL THEN
    RAISE EXCEPTION 'VAT invoice was not linked';
  END IF;

  SELECT count(*) INTO v_vat_count
  FROM public.vat_invoices
  WHERE id = v_linked_vat_id
    AND invoice_type = 'OUTPUT'
    AND customer_id = v_customer_id
    AND invoice_no = 'SI-VAT-TEST'
    AND symbol = 'OUTPUT'
    AND issue_date = DATE '2026-08-19'
    AND buyer_tax_code = '0312345678'
    AND total_before_tax = 200
    AND vat_amount = 20
    AND total_amount = 220;

  IF v_vat_count <> 1 THEN
    RAISE EXCEPTION 'VAT Output header did not match Sales Invoice';
  END IF;

  SELECT count(*) INTO v_item_count
  FROM public.vat_invoice_items
  WHERE vat_invoice_id = v_linked_vat_id
    AND product_id = v_vat_product_id
    AND quantity = 2
    AND unit_price = 100
    AND vat_rate = 10
    AND amount = 200;

  IF v_item_count <> 1 THEN
    RAISE EXCEPTION 'VAT Output items did not match Sales Invoice items';
  END IF;

  SELECT ccp.current_debt INTO v_first_debt
  FROM public.customer_credit_profiles ccp
  WHERE ccp.customer_id = v_customer_id;

  PERFORM public.post_sales_invoice(v_vat_invoice_id);

  SELECT count(*) INTO v_vat_count
  FROM public.vat_invoices
  WHERE invoice_type = 'OUTPUT'
    AND symbol = 'OUTPUT'
    AND customer_id = v_customer_id
    AND invoice_no = 'SI-VAT-TEST';

  SELECT count(*) INTO v_ledger_count
  FROM public.customer_ledger_entries
  WHERE sales_invoice_id = v_vat_invoice_id
    AND entry_type = 'INVOICE';

  SELECT ccp.current_debt INTO v_second_debt
  FROM public.customer_credit_profiles ccp
  WHERE ccp.customer_id = v_customer_id;

  IF v_vat_count <> 1 OR v_ledger_count <> 1 OR v_second_debt <> v_first_debt THEN
    RAISE EXCEPTION 'Retry created duplicate VAT/ledger or changed debt';
  END IF;

  BEGIN
    INSERT INTO public.customer_ledger_entries (customer_id, sales_invoice_id, entry_type, debit_amount, entry_date)
    VALUES (v_customer_id, v_vat_invoice_id, 'INVOICE', 220, DATE '2026-08-19');
    RAISE EXCEPTION 'Duplicate invoice ledger insert should fail';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;

  INSERT INTO public.sales_invoices (id, code, customer_id, sales_order_id, delivery_order_id, invoice_date)
  VALUES (v_no_vat_invoice_id, 'SI-NOVAT-TEST', v_customer_id, v_sales_order_id, v_no_vat_delivery_id, DATE '2026-08-19');

  INSERT INTO public.sales_invoice_items (sales_invoice_id, product_id, quantity, unit_price, vat_rate, line_amount)
  VALUES (v_no_vat_invoice_id, v_no_vat_product_id, 1, 50, 0, 50);

  PERFORM public.post_sales_invoice(v_no_vat_invoice_id);

  IF EXISTS (
    SELECT 1
    FROM public.sales_invoices si
    WHERE si.id = v_no_vat_invoice_id
      AND si.vat_invoice_id IS NOT NULL
  ) OR EXISTS (
    SELECT 1
    FROM public.vat_invoices vi
    WHERE vi.invoice_type = 'OUTPUT'
      AND vi.customer_id = v_customer_id
      AND vi.invoice_no = 'SI-NOVAT-TEST'
  ) THEN
    RAISE EXCEPTION 'No-VAT invoice created a VAT Output';
  END IF;

  INSERT INTO public.sales_invoices (id, code, customer_id, sales_order_id, delivery_order_id, invoice_date)
  VALUES (v_conflict_invoice_id, 'SI-CONFLICT-TEST', v_customer_id, v_sales_order_id, v_conflict_delivery_id, DATE '2026-08-19');

  INSERT INTO public.sales_invoice_items (sales_invoice_id, product_id, quantity, unit_price, vat_rate, line_amount)
  VALUES (v_conflict_invoice_id, v_vat_product_id, 1, 100, 10, 100);

  INSERT INTO public.vat_invoices (
    invoice_type,
    customer_id,
    invoice_no,
    symbol,
    issue_date,
    total_before_tax,
    vat_amount,
    total_amount,
    verification_status,
    status,
    note
  ) VALUES (
    'OUTPUT',
    v_customer_id,
    'SI-CONFLICT-TEST',
    'OUTPUT',
    DATE '2026-08-19',
    1,
    1,
    2,
    'VERIFIED',
    'VERIFIED',
    'Conflicting test VAT Output'
  );

  BEGIN
    PERFORM public.post_sales_invoice(v_conflict_invoice_id);
    RAISE EXCEPTION 'Conflicting VAT Output should fail posting';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'Existing VAT Output identity conflicts%' THEN
      RAISE;
    END IF;
  END;

  IF EXISTS (
    SELECT 1
    FROM public.sales_invoices si
    WHERE si.id = v_conflict_invoice_id
      AND si.status <> 'DRAFT'
  ) OR EXISTS (
    SELECT 1
    FROM public.customer_ledger_entries cle
    WHERE cle.sales_invoice_id = v_conflict_invoice_id
  ) THEN
    RAISE EXCEPTION 'Failed VAT posting was not rolled back';
  END IF;
END $$;

ROLLBACK;
