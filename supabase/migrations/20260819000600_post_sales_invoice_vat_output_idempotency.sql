-- Make Sales Invoice posting create exactly one linked VAT Output when VAT exists.

ALTER TABLE public.sales_invoices
  ADD COLUMN IF NOT EXISTS vat_invoice_id UUID REFERENCES public.vat_invoices(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.customer_ledger_entries
    WHERE sales_invoice_id IS NOT NULL
      AND entry_type = 'INVOICE'
    GROUP BY sales_invoice_id
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Cannot add invoice ledger uniqueness. Reconcile duplicate INVOICE ledger rows by sales_invoice_id first.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.vat_invoices
    WHERE invoice_type = 'OUTPUT'
      AND symbol = 'OUTPUT'
      AND customer_id IS NOT NULL
    GROUP BY invoice_type, symbol, customer_id, invoice_no
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Cannot add VAT Output uniqueness. Reconcile duplicate OUTPUT/OUTPUT VAT rows by customer_id and invoice_no first.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS customer_ledger_entries_invoice_unique_idx
  ON public.customer_ledger_entries(sales_invoice_id)
  WHERE sales_invoice_id IS NOT NULL AND entry_type = 'INVOICE';

CREATE UNIQUE INDEX IF NOT EXISTS sales_invoices_vat_invoice_unique_idx
  ON public.sales_invoices(vat_invoice_id)
  WHERE vat_invoice_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS vat_invoices_sales_output_unique_idx
  ON public.vat_invoices(invoice_type, symbol, customer_id, invoice_no)
  WHERE invoice_type = 'OUTPUT' AND symbol = 'OUTPUT' AND customer_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.ensure_sales_invoice_vat_output(p_invoice_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public AS $$
DECLARE
  inv public.sales_invoices%ROWTYPE;
  customer_tax_code TEXT;
  vat_id UUID;
  existing_item_before_tax NUMERIC(18,2);
  existing_item_vat NUMERIC(18,2);
  computed_before_tax NUMERIC(18,2);
  computed_vat_amount NUMERIC(18,2);
BEGIN
  SELECT * INTO inv
  FROM public.sales_invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales invoice not found';
  END IF;

  SELECT
    round(COALESCE(SUM(line_amount), 0), 2),
    round(COALESCE(SUM(line_amount * vat_rate / 100), 0), 2)
  INTO computed_before_tax, computed_vat_amount
  FROM public.sales_invoice_items
  WHERE sales_invoice_id = inv.id;

  IF COALESCE(inv.vat_amount, 0) <= 0
     OR computed_vat_amount <= 0
     OR NOT EXISTS (
       SELECT 1
       FROM public.sales_invoice_items
       WHERE sales_invoice_id = inv.id
         AND line_amount > 0
         AND vat_rate > 0
     )
  THEN
    RETURN NULL;
  END IF;

  IF abs(computed_before_tax - inv.total_before_tax) > 0.01
     OR abs(computed_vat_amount - inv.vat_amount) > 0.01
     OR abs((computed_before_tax + computed_vat_amount) - inv.total_amount) > 0.01
  THEN
    RAISE EXCEPTION 'Sales invoice VAT totals do not match detail lines';
  END IF;

  IF inv.vat_invoice_id IS NOT NULL THEN
    SELECT
      round(COALESCE(SUM(vii.amount), 0), 2),
      round(COALESCE(SUM(vii.amount * vii.vat_rate / 100), 0), 2)
    INTO existing_item_before_tax, existing_item_vat
    FROM public.vat_invoice_items vii
    WHERE vii.vat_invoice_id = inv.vat_invoice_id;

    IF NOT EXISTS (
      SELECT 1
      FROM public.vat_invoices vi
      WHERE vi.id = inv.vat_invoice_id
        AND vi.invoice_type = 'OUTPUT'
        AND vi.customer_id = inv.customer_id
        AND vi.invoice_no = inv.code
        AND vi.symbol = 'OUTPUT'
        AND vi.issue_date = inv.invoice_date
        AND abs(vi.total_before_tax - inv.total_before_tax) <= 0.01
        AND abs(vi.vat_amount - inv.vat_amount) <= 0.01
        AND abs(vi.total_amount - inv.total_amount) <= 0.01
    ) OR abs(existing_item_before_tax - inv.total_before_tax) > 0.01
       OR abs(existing_item_vat - inv.vat_amount) > 0.01 THEN
      RAISE EXCEPTION 'Linked VAT Output does not match sales invoice %', inv.code;
    END IF;

    RETURN inv.vat_invoice_id;
  END IF;

  SELECT c.tax_code INTO customer_tax_code
  FROM public.customers c
  WHERE c.id = inv.customer_id;

  INSERT INTO public.vat_invoices (
    invoice_type,
    customer_id,
    invoice_no,
    symbol,
    issue_date,
    seller_tax_code,
    buyer_tax_code,
    total_before_tax,
    vat_amount,
    total_amount,
    verification_status,
    status,
    note
  ) VALUES (
    'OUTPUT',
    inv.customer_id,
    inv.code,
    'OUTPUT',
    inv.invoice_date,
    NULL,
    customer_tax_code,
    inv.total_before_tax,
    inv.vat_amount,
    inv.total_amount,
    'VERIFIED',
    'VERIFIED',
    'Auto-created from sales invoice ' || inv.code
  )
  ON CONFLICT (invoice_type, symbol, customer_id, invoice_no)
    WHERE invoice_type = 'OUTPUT' AND symbol = 'OUTPUT' AND customer_id IS NOT NULL
  DO UPDATE SET updated_at = public.vat_invoices.updated_at
  RETURNING id INTO vat_id;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vat_invoices vi
    WHERE vi.id = vat_id
      AND vi.issue_date = inv.invoice_date
      AND abs(vi.total_before_tax - inv.total_before_tax) <= 0.01
      AND abs(vi.vat_amount - inv.vat_amount) <= 0.01
      AND abs(vi.total_amount - inv.total_amount) <= 0.01
  ) THEN
    RAISE EXCEPTION 'Existing VAT Output identity conflicts with sales invoice %', inv.code;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.vat_invoice_items WHERE vat_invoice_id = vat_id
  ) THEN
    INSERT INTO public.vat_invoice_items (
      vat_invoice_id,
      product_id,
      raw_description,
      quantity,
      uom_id,
      unit_price,
      vat_rate,
      amount
    )
    SELECT
      vat_id,
      sii.product_id,
      p.name,
      sii.quantity,
      sii.uom_id,
      sii.unit_price,
      sii.vat_rate,
      sii.line_amount
    FROM public.sales_invoice_items sii
    JOIN public.products p ON p.id = sii.product_id
    WHERE sii.sales_invoice_id = inv.id;
  ELSE
    SELECT
      round(COALESCE(SUM(vii.amount), 0), 2),
      round(COALESCE(SUM(vii.amount * vii.vat_rate / 100), 0), 2)
    INTO existing_item_before_tax, existing_item_vat
    FROM public.vat_invoice_items vii
    WHERE vii.vat_invoice_id = vat_id;

    IF abs(existing_item_before_tax - inv.total_before_tax) > 0.01
       OR abs(existing_item_vat - inv.vat_amount) > 0.01 THEN
      RAISE EXCEPTION 'Existing VAT Output items conflict with sales invoice %', inv.code;
    END IF;
  END IF;

  UPDATE public.sales_invoices
  SET vat_invoice_id = vat_id
  WHERE id = inv.id
    AND vat_invoice_id IS NULL;

  RETURN vat_id;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_sales_invoice_vat_output(UUID) FROM PUBLIC;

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

  projected_debt := profile.current_debt + inv.total_amount;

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
      profile.current_debt,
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
    profile.current_debt,
    inv.total_amount,
    projected_debt,
    profile.credit_limit,
    'PASS'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.post_sales_invoice(UUID) TO authenticated;

DO $$
DECLARE
  zero_vat_links_before INTEGER;
  zero_vat_links_after INTEGER;
BEGIN
  SELECT count(*) INTO zero_vat_links_before
  FROM public.sales_invoices si
  JOIN public.vat_invoices vi ON vi.id = si.vat_invoice_id
  WHERE si.vat_amount = 0
    AND vi.invoice_type = 'OUTPUT'
    AND vi.symbol = 'OUTPUT'
    AND vi.invoice_no = si.code
    AND vi.customer_id = si.customer_id
    AND vi.vat_amount = 0
    AND vi.note = 'Auto-created from sales invoice ' || si.code;

  WITH zero_vat_links AS (
    SELECT si.id AS sales_invoice_id, vi.id AS vat_invoice_id
    FROM public.sales_invoices si
    JOIN public.vat_invoices vi ON vi.id = si.vat_invoice_id
    WHERE si.vat_amount = 0
      AND vi.invoice_type = 'OUTPUT'
      AND vi.symbol = 'OUTPUT'
      AND vi.invoice_no = si.code
      AND vi.customer_id = si.customer_id
      AND vi.vat_amount = 0
      AND vi.note = 'Auto-created from sales invoice ' || si.code
  ),
  unlinked AS (
    UPDATE public.sales_invoices si
    SET vat_invoice_id = NULL
    FROM zero_vat_links zl
    WHERE si.id = zl.sales_invoice_id
    RETURNING zl.vat_invoice_id
  )
  UPDATE public.vat_invoices vi
  SET status = 'REJECTED',
      note = concat_ws(' | ', vi.note, 'Rejected by migration 20260819000600: linked Sales Invoice has zero VAT')
  WHERE vi.id IN (SELECT vat_invoice_id FROM unlinked)
    AND vi.status <> 'REJECTED';

  SELECT count(*) INTO zero_vat_links_after
  FROM public.sales_invoices si
  JOIN public.vat_invoices vi ON vi.id = si.vat_invoice_id
  WHERE si.vat_amount = 0
    AND vi.invoice_type = 'OUTPUT'
    AND vi.symbol = 'OUTPUT'
    AND vi.invoice_no = si.code
    AND vi.customer_id = si.customer_id
    AND vi.vat_amount = 0
    AND vi.note LIKE 'Auto-created from sales invoice %';

  RAISE NOTICE 'Sales invoice zero-VAT Output cleanup: linked_before=%, linked_after=%',
    zero_vat_links_before, zero_vat_links_after;
END $$;

DO $$
DECLARE
  invoice_row RECORD;
  missing_before INTEGER;
  missing_after INTEGER;
  skipped_after INTEGER;
BEGIN
  SELECT count(*) INTO missing_before
  FROM public.sales_invoices si
  WHERE si.status IN ('POSTED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE')
    AND si.vat_invoice_id IS NULL
    AND si.vat_amount > 0
    AND EXISTS (
      SELECT 1
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
        AND sii.line_amount > 0
        AND sii.vat_rate > 0
    )
    AND abs(si.total_before_tax - (
      SELECT round(COALESCE(SUM(sii.line_amount), 0), 2)
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
    )) <= 0.01
    AND abs(si.vat_amount - (
      SELECT round(COALESCE(SUM(sii.line_amount * sii.vat_rate / 100), 0), 2)
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
    )) <= 0.01
    AND abs(si.total_amount - (
      SELECT round(COALESCE(SUM(sii.line_amount + sii.line_amount * sii.vat_rate / 100), 0), 2)
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
    )) <= 0.01;

  FOR invoice_row IN
    SELECT si.id
    FROM public.sales_invoices si
    WHERE si.status IN ('POSTED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE')
      AND si.vat_invoice_id IS NULL
      AND si.vat_amount > 0
      AND EXISTS (
        SELECT 1
        FROM public.sales_invoice_items sii
        WHERE sii.sales_invoice_id = si.id
          AND sii.line_amount > 0
          AND sii.vat_rate > 0
      )
      AND abs(si.total_before_tax - (
        SELECT round(COALESCE(SUM(sii.line_amount), 0), 2)
        FROM public.sales_invoice_items sii
        WHERE sii.sales_invoice_id = si.id
      )) <= 0.01
      AND abs(si.vat_amount - (
        SELECT round(COALESCE(SUM(sii.line_amount * sii.vat_rate / 100), 0), 2)
        FROM public.sales_invoice_items sii
        WHERE sii.sales_invoice_id = si.id
      )) <= 0.01
      AND abs(si.total_amount - (
        SELECT round(COALESCE(SUM(sii.line_amount + sii.line_amount * sii.vat_rate / 100), 0), 2)
        FROM public.sales_invoice_items sii
        WHERE sii.sales_invoice_id = si.id
      )) <= 0.01
  LOOP
    PERFORM public.ensure_sales_invoice_vat_output(invoice_row.id);
  END LOOP;

  SELECT count(*) INTO missing_after
  FROM public.sales_invoices si
  WHERE si.status IN ('POSTED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE')
    AND si.vat_invoice_id IS NULL
    AND si.vat_amount > 0
    AND EXISTS (
      SELECT 1
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
        AND sii.line_amount > 0
        AND sii.vat_rate > 0
    )
    AND abs(si.total_before_tax - (
      SELECT round(COALESCE(SUM(sii.line_amount), 0), 2)
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
    )) <= 0.01
    AND abs(si.vat_amount - (
      SELECT round(COALESCE(SUM(sii.line_amount * sii.vat_rate / 100), 0), 2)
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
    )) <= 0.01
    AND abs(si.total_amount - (
      SELECT round(COALESCE(SUM(sii.line_amount + sii.line_amount * sii.vat_rate / 100), 0), 2)
      FROM public.sales_invoice_items sii
      WHERE sii.sales_invoice_id = si.id
    )) <= 0.01;

  SELECT count(*) INTO skipped_after
  FROM public.sales_invoices si
  WHERE si.status IN ('POSTED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE')
    AND si.vat_invoice_id IS NULL
    AND si.vat_amount > 0;

  RAISE NOTICE 'Sales invoice VAT Output backfill: eligible_missing_before=%, eligible_missing_after=%, total_positive_unlinked_after=%',
    missing_before, missing_after, skipped_after;
END $$;

COMMENT ON FUNCTION public.ensure_sales_invoice_vat_output(UUID) IS
  'Internal helper used by post_sales_invoice and migration backfill. Creates/links one VAT Output only when the sales invoice has positive VAT.';

COMMENT ON INDEX public.customer_ledger_entries_invoice_unique_idx IS
  'Prevents duplicate receivable ledger postings for the same Sales Invoice.';

COMMENT ON INDEX public.vat_invoices_sales_output_unique_idx IS
  'Prevents duplicate auto-created VAT Output rows for the same Sales Invoice code and customer.';

COMMENT ON COLUMN public.sales_invoices.vat_invoice_id IS
  'Linked VAT Output generated from Sales Invoice posting when the invoice has positive VAT.';

/*
Reconciliation query for rows that cannot be safely backfilled:

SELECT
  si.id,
  si.code,
  si.status,
  si.invoice_date,
  si.customer_id,
  si.total_before_tax,
  si.vat_amount,
  si.total_amount,
  round(COALESCE(SUM(sii.line_amount), 0), 2) AS line_before_tax,
  round(COALESCE(SUM(sii.line_amount * sii.vat_rate / 100), 0), 2) AS line_vat_amount,
  round(COALESCE(SUM(sii.line_amount + sii.line_amount * sii.vat_rate / 100), 0), 2) AS line_total
FROM public.sales_invoices si
LEFT JOIN public.sales_invoice_items sii ON sii.sales_invoice_id = si.id
WHERE si.status IN ('POSTED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE')
  AND si.vat_invoice_id IS NULL
  AND si.vat_amount > 0
GROUP BY si.id;
*/
