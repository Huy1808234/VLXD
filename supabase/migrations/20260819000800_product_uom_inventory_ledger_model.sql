-- Product/UOM and inventory ledger hardening.
-- Keep legacy columns for API compatibility, but make stock_movements + inventory_balances
-- the canonical stock path for posting, reservation and availability.

CREATE TABLE IF NOT EXISTS public.product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES public.product_categories(id) ON DELETE SET NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (length(trim(code)) > 0),
  CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE TABLE IF NOT EXISTS public.uoms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  dimension TEXT NOT NULL CHECK (dimension IN ('COUNT', 'MASS', 'VOLUME', 'LENGTH', 'UNKNOWN')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (length(trim(code)) > 0)
);

CREATE TABLE IF NOT EXISTS public.uom_conversions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES public.products(id) ON DELETE CASCADE,
  from_uom_id UUID NOT NULL REFERENCES public.uoms(id),
  to_uom_id UUID NOT NULL REFERENCES public.uoms(id),
  conversion_rate NUMERIC(24,8) NOT NULL CHECK (conversion_rate > 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_uom_id <> to_uom_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uom_conversions_unique_idx
  ON public.uom_conversions(COALESCE(product_id, '00000000-0000-0000-0000-000000000000'::uuid), from_uom_id, to_uom_id)
  WHERE is_active;

INSERT INTO public.product_categories (code, name)
VALUES ('LEGACY', 'Legacy catalog')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.uoms (code, name, dimension)
VALUES
  ('BAG', 'Bag', 'COUNT'),
  ('TON', 'Ton', 'MASS'),
  ('KG', 'Kilogram', 'MASS'),
  ('M3', 'Cubic meter', 'VOLUME'),
  ('PIECE', 'Piece', 'COUNT'),
  ('BOX', 'Box', 'COUNT'),
  ('CAN', 'Can', 'COUNT'),
  ('M', 'Meter', 'LENGTH'),
  ('LITER', 'Liter', 'VOLUME'),
  ('UNSPECIFIED', 'Unspecified legacy unit', 'UNKNOWN')
ON CONFLICT (code) DO NOTHING;

CREATE OR REPLACE FUNCTION public.ensure_uom_from_legacy(p_unit TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cleaned TEXT := NULLIF(trim(COALESCE(p_unit, '')), '');
  normalized TEXT := lower(NULLIF(trim(COALESCE(p_unit, '')), ''));
  target_code TEXT;
  target_name TEXT;
  target_dimension TEXT;
  target_id UUID;
BEGIN
  target_code := CASE
    WHEN normalized IS NULL THEN 'UNSPECIFIED'
    WHEN normalized IN ('bag', 'bao') THEN 'BAG'
    WHEN normalized IN ('ton', 'tan') THEN 'TON'
    WHEN normalized = 'kg' THEN 'KG'
    WHEN normalized IN ('m3', 'm^3') THEN 'M3'
    WHEN normalized IN ('piece', 'pcs', 'vien') THEN 'PIECE'
    WHEN normalized IN ('box', 'thung') THEN 'BOX'
    WHEN normalized IN ('can', 'lon') THEN 'CAN'
    WHEN normalized IN ('m', 'meter', 'met') THEN 'M'
    WHEN normalized IN ('l', 'liter', 'litre', 'lit') THEN 'LITER'
    ELSE 'LEGACY_' || upper(substr(md5(cleaned), 1, 12))
  END;

  target_name := COALESCE(cleaned, 'Unspecified legacy unit');
  target_dimension := CASE target_code
    WHEN 'TON' THEN 'MASS'
    WHEN 'KG' THEN 'MASS'
    WHEN 'M3' THEN 'VOLUME'
    WHEN 'M' THEN 'LENGTH'
    WHEN 'LITER' THEN 'VOLUME'
    WHEN 'UNSPECIFIED' THEN 'UNKNOWN'
    WHEN 'BAG' THEN 'COUNT'
    WHEN 'PIECE' THEN 'COUNT'
    WHEN 'BOX' THEN 'COUNT'
    WHEN 'CAN' THEN 'COUNT'
    ELSE 'UNKNOWN'
  END;

  INSERT INTO public.uoms (code, name, dimension)
  VALUES (target_code, target_name, target_dimension)
  ON CONFLICT (code) DO UPDATE
    SET name = COALESCE(NULLIF(public.uoms.name, ''), EXCLUDED.name),
        updated_at = now()
  RETURNING id INTO target_id;

  RETURN target_id;
END;
$$;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS sku TEXT,
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.product_categories(id),
  ADD COLUMN IF NOT EXISTS base_uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS purchase_uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS sales_uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS costing_method TEXT NOT NULL DEFAULT 'WEIGHTED_AVERAGE',
  ADD COLUMN IF NOT EXISTS track_batch BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS products_sku_unique_idx
  ON public.products(sku)
  WHERE sku IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_costing_method_supported_chk') THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_costing_method_supported_chk
      CHECK (costing_method = 'WEIGHTED_AVERAGE');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.apply_product_defaults()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  legacy_category_id UUID;
  inferred_uom_id UUID;
BEGIN
  SELECT id INTO legacy_category_id FROM public.product_categories WHERE code = 'LEGACY';
  IF NEW.category_id IS NULL THEN
    NEW.category_id := legacy_category_id;
  END IF;

  IF NEW.base_uom_id IS NULL THEN
    inferred_uom_id := public.ensure_uom_from_legacy(NEW.unit);
    NEW.base_uom_id := inferred_uom_id;
  END IF;
  NEW.purchase_uom_id := COALESCE(NEW.purchase_uom_id, NEW.base_uom_id);
  NEW.sales_uom_id := COALESCE(NEW.sales_uom_id, NEW.base_uom_id);
  NEW.costing_method := COALESCE(NEW.costing_method, 'WEIGHTED_AVERAGE');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_apply_erp_defaults ON public.products;
CREATE TRIGGER products_apply_erp_defaults
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.apply_product_defaults();

UPDATE public.products p
SET category_id = COALESCE(p.category_id, pc.id),
    base_uom_id = COALESCE(p.base_uom_id, public.ensure_uom_from_legacy(p.unit)),
    purchase_uom_id = COALESCE(p.purchase_uom_id, p.base_uom_id, public.ensure_uom_from_legacy(p.unit)),
    sales_uom_id = COALESCE(p.sales_uom_id, p.base_uom_id, public.ensure_uom_from_legacy(p.unit)),
    costing_method = COALESCE(p.costing_method, 'WEIGHTED_AVERAGE')
FROM public.product_categories pc
WHERE pc.code = 'LEGACY';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_category_required_chk') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_category_required_chk CHECK (category_id IS NOT NULL) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_base_uom_required_chk') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_base_uom_required_chk CHECK (base_uom_id IS NOT NULL) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_purchase_uom_required_chk') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_purchase_uom_required_chk CHECK (purchase_uom_id IS NOT NULL) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_sales_uom_required_chk') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_sales_uom_required_chk CHECK (sales_uom_id IS NOT NULL) NOT VALID;
  END IF;
END $$;

ALTER TABLE public.products VALIDATE CONSTRAINT products_category_required_chk;
ALTER TABLE public.products VALIDATE CONSTRAINT products_base_uom_required_chk;
ALTER TABLE public.products VALIDATE CONSTRAINT products_purchase_uom_required_chk;
ALTER TABLE public.products VALIDATE CONSTRAINT products_sales_uom_required_chk;

CREATE OR REPLACE FUNCTION public.resolve_product_uom_conversion(
  p_product_id UUID,
  p_from_uom_id UUID,
  p_to_uom_id UUID
)
RETURNS NUMERIC LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  rate NUMERIC(24,8);
  from_dimension TEXT;
  to_dimension TEXT;
BEGIN
  IF p_from_uom_id IS NULL OR p_to_uom_id IS NULL THEN
    RAISE EXCEPTION 'UOM is required for product conversion';
  END IF;
  IF p_from_uom_id = p_to_uom_id THEN
    RETURN 1;
  END IF;

  SELECT conversion_rate INTO rate
  FROM public.uom_conversions
  WHERE is_active
    AND product_id = p_product_id
    AND from_uom_id = p_from_uom_id
    AND to_uom_id = p_to_uom_id
  LIMIT 1;
  IF rate IS NOT NULL THEN
    RETURN rate;
  END IF;

  SELECT 1 / conversion_rate INTO rate
  FROM public.uom_conversions
  WHERE is_active
    AND product_id = p_product_id
    AND from_uom_id = p_to_uom_id
    AND to_uom_id = p_from_uom_id
  LIMIT 1;
  IF rate IS NOT NULL THEN
    RETURN rate;
  END IF;

  SELECT f.dimension, t.dimension INTO from_dimension, to_dimension
  FROM public.uoms f
  JOIN public.uoms t ON t.id = p_to_uom_id
  WHERE f.id = p_from_uom_id;

  IF from_dimension IS DISTINCT FROM to_dimension THEN
    RAISE EXCEPTION 'Cross-dimension UOM conversion requires a product-specific rate';
  END IF;

  SELECT conversion_rate INTO rate
  FROM public.uom_conversions
  WHERE is_active
    AND product_id IS NULL
    AND from_uom_id = p_from_uom_id
    AND to_uom_id = p_to_uom_id
  LIMIT 1;
  IF rate IS NOT NULL THEN
    RETURN rate;
  END IF;

  SELECT 1 / conversion_rate INTO rate
  FROM public.uom_conversions
  WHERE is_active
    AND product_id IS NULL
    AND from_uom_id = p_to_uom_id
    AND to_uom_id = p_from_uom_id
  LIMIT 1;
  IF rate IS NOT NULL THEN
    RETURN rate;
  END IF;

  RAISE EXCEPTION 'Missing UOM conversion for product %', p_product_id;
END;
$$;

ALTER TABLE public.purchase_order_items
  ADD COLUMN IF NOT EXISTS uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(18,3);

ALTER TABLE public.goods_receipt_items
  ADD COLUMN IF NOT EXISTS uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(18,3),
  ADD COLUMN IF NOT EXISTS estimated_unit_cost NUMERIC(18,2);

ALTER TABLE public.purchase_invoice_items
  ADD COLUMN IF NOT EXISTS uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(18,3);

ALTER TABLE public.sales_order_items
  ADD COLUMN IF NOT EXISTS input_uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS conversion_rate NUMERIC(24,8),
  ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(18,3),
  ADD COLUMN IF NOT EXISTS delivered_base_qty NUMERIC(18,3) NOT NULL DEFAULT 0;

ALTER TABLE public.sales_invoice_items
  ADD COLUMN IF NOT EXISTS input_uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS conversion_rate NUMERIC(24,8),
  ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(18,3);

ALTER TABLE public.delivery_order_items
  ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(18,3);

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS posted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS reversal_of_movement_id UUID REFERENCES public.stock_movements(id);

ALTER TABLE public.stock_movement_items
  ADD COLUMN IF NOT EXISTS input_quantity NUMERIC(18,3),
  ADD COLUMN IF NOT EXISTS input_uom_id UUID REFERENCES public.uoms(id),
  ADD COLUMN IF NOT EXISTS conversion_rate NUMERIC(24,8),
  ADD COLUMN IF NOT EXISTS base_quantity NUMERIC(18,3),
  ADD COLUMN IF NOT EXISTS total_cost NUMERIC(18,2),
  ADD COLUMN IF NOT EXISTS source_type TEXT,
  ADD COLUMN IF NOT EXISTS source_id UUID,
  ADD COLUMN IF NOT EXISTS source_line_id UUID,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.inventory_balances
  ADD COLUMN IF NOT EXISTS average_unit_cost NUMERIC(18,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS inventory_value NUMERIC(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS on_hand_qty NUMERIC(18,3) GENERATED ALWAYS AS (quantity_on_hand) STORED,
  ADD COLUMN IF NOT EXISTS available_qty NUMERIC(18,3) GENERATED ALWAYS AS (GREATEST(quantity_on_hand - reserved_qty, 0)) STORED;

ALTER TABLE public.goods_receipt_notes
  ADD COLUMN IF NOT EXISTS stock_movement_id UUID REFERENCES public.stock_movements(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS stock_movements_posted_source_unique_idx
  ON public.stock_movements(movement_type, reference_type, reference_id)
  WHERE status = 'POSTED' AND reference_type IS NOT NULL AND reference_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS stock_movement_items_source_line_unique_idx
  ON public.stock_movement_items(source_type, source_id, source_line_id)
  WHERE source_type IS NOT NULL AND source_id IS NOT NULL AND source_line_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS goods_receipt_notes_stock_movement_unique_idx
  ON public.goods_receipt_notes(stock_movement_id)
  WHERE stock_movement_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.apply_product_line_uom_defaults()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  product_row public.products%ROWTYPE;
  line_uom_id UUID;
  line_rate NUMERIC(24,8);
BEGIN
  SELECT * INTO product_row FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  IF TG_TABLE_NAME = 'purchase_order_items' THEN
    line_uom_id := COALESCE(NEW.uom_id, product_row.purchase_uom_id, product_row.base_uom_id);
    NEW.uom_id := line_uom_id;
    NEW.base_quantity := round(NEW.ordered_quantity * public.resolve_product_uom_conversion(NEW.product_id, line_uom_id, product_row.base_uom_id), 3);
  ELSIF TG_TABLE_NAME = 'goods_receipt_items' THEN
    line_uom_id := COALESCE(NEW.uom_id, product_row.purchase_uom_id, product_row.base_uom_id);
    NEW.uom_id := line_uom_id;
    NEW.base_quantity := round(NEW.received_quantity * public.resolve_product_uom_conversion(NEW.product_id, line_uom_id, product_row.base_uom_id), 3);
  ELSIF TG_TABLE_NAME = 'purchase_invoice_items' THEN
    line_uom_id := COALESCE(NEW.uom_id, product_row.purchase_uom_id, product_row.base_uom_id);
    NEW.uom_id := line_uom_id;
    NEW.base_quantity := round(NEW.invoiced_quantity * public.resolve_product_uom_conversion(NEW.product_id, line_uom_id, product_row.base_uom_id), 3);
  ELSIF TG_TABLE_NAME = 'sales_order_items' THEN
    IF NEW.uom_id IS NOT NULL AND NEW.uom_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      line_uom_id := NEW.uom_id::uuid;
    END IF;
    line_uom_id := COALESCE(line_uom_id, NEW.input_uom_id, product_row.sales_uom_id, product_row.base_uom_id);
    line_rate := public.resolve_product_uom_conversion(NEW.product_id, line_uom_id, product_row.base_uom_id);
    NEW.uom_id := line_uom_id::text;
    NEW.input_uom_id := line_uom_id;
    NEW.conversion_rate := line_rate;
    NEW.base_quantity := round(NEW.quantity * line_rate, 3);
    NEW.delivered_base_qty := COALESCE(NEW.delivered_base_qty, 0);
  ELSIF TG_TABLE_NAME = 'sales_invoice_items' THEN
    IF NEW.uom_id IS NOT NULL AND NEW.uom_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      line_uom_id := NEW.uom_id::uuid;
    END IF;
    line_uom_id := COALESCE(line_uom_id, NEW.input_uom_id, product_row.sales_uom_id, product_row.base_uom_id);
    line_rate := public.resolve_product_uom_conversion(NEW.product_id, line_uom_id, product_row.base_uom_id);
    NEW.uom_id := line_uom_id::text;
    NEW.input_uom_id := line_uom_id;
    NEW.conversion_rate := line_rate;
    NEW.base_quantity := round(NEW.quantity * line_rate, 3);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS purchase_order_items_uom_defaults ON public.purchase_order_items;
CREATE TRIGGER purchase_order_items_uom_defaults
  BEFORE INSERT OR UPDATE ON public.purchase_order_items
  FOR EACH ROW EXECUTE FUNCTION public.apply_product_line_uom_defaults();

DROP TRIGGER IF EXISTS goods_receipt_items_uom_defaults ON public.goods_receipt_items;
CREATE TRIGGER goods_receipt_items_uom_defaults
  BEFORE INSERT OR UPDATE ON public.goods_receipt_items
  FOR EACH ROW EXECUTE FUNCTION public.apply_product_line_uom_defaults();

DROP TRIGGER IF EXISTS purchase_invoice_items_uom_defaults ON public.purchase_invoice_items;
CREATE TRIGGER purchase_invoice_items_uom_defaults
  BEFORE INSERT OR UPDATE ON public.purchase_invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.apply_product_line_uom_defaults();

DROP TRIGGER IF EXISTS sales_order_items_uom_defaults ON public.sales_order_items;
CREATE TRIGGER sales_order_items_uom_defaults
  BEFORE INSERT OR UPDATE ON public.sales_order_items
  FOR EACH ROW EXECUTE FUNCTION public.apply_product_line_uom_defaults();

DROP TRIGGER IF EXISTS sales_invoice_items_uom_defaults ON public.sales_invoice_items;
CREATE TRIGGER sales_invoice_items_uom_defaults
  BEFORE INSERT OR UPDATE ON public.sales_invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.apply_product_line_uom_defaults();

CREATE OR REPLACE FUNCTION public.sync_legacy_inventory_projection(
  p_warehouse_id UUID,
  p_product_id UUID,
  p_batch_no TEXT,
  p_expiry_date DATE
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  balance_row public.inventory_balances%ROWTYPE;
BEGIN
  SELECT * INTO balance_row
  FROM public.inventory_balances
  WHERE warehouse_id = p_warehouse_id
    AND product_id = p_product_id
    AND batch_no = COALESCE(p_batch_no, 'UNBATCHED')
    AND expiry_date = COALESCE(p_expiry_date, DATE '9999-12-31');

  IF FOUND THEN
    INSERT INTO public.inventory_stocks (warehouse_id, product_id, batch_no, expiry_date, quantity_on_hand, reserved_quantity)
    VALUES (balance_row.warehouse_id, balance_row.product_id, balance_row.batch_no, balance_row.expiry_date, balance_row.quantity_on_hand, balance_row.reserved_qty)
    ON CONFLICT (warehouse_id, product_id, batch_no, expiry_date)
    DO UPDATE SET quantity_on_hand = EXCLUDED.quantity_on_hand,
                  reserved_quantity = EXCLUDED.reserved_quantity,
                  updated_at = now();
  END IF;

  PERFORM public.sync_product_stock_quantity(p_product_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_direct_inventory_balance_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.inventory_workflow', true) IS DISTINCT FROM 'on'
    AND current_setting('app.procurement_workflow', true) IS DISTINCT FROM 'on'
    AND current_setting('app.sales_workflow', true) IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Inventory projections can only be changed by stock workflow functions';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS inventory_balances_workflow_guard ON public.inventory_balances;
CREATE TRIGGER inventory_balances_workflow_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_balances
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_inventory_balance_change();

DROP TRIGGER IF EXISTS inventory_stocks_workflow_guard ON public.inventory_stocks;
CREATE TRIGGER inventory_stocks_workflow_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.inventory_stocks
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_inventory_balance_change();

CREATE OR REPLACE FUNCTION public.prevent_direct_product_stock_quantity_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    AND NEW.stock_quantity IS DISTINCT FROM OLD.stock_quantity
    AND current_setting('app.inventory_workflow', true) IS DISTINCT FROM 'on'
    AND current_setting('app.procurement_workflow', true) IS DISTINCT FROM 'on'
    AND current_setting('app.sales_workflow', true) IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Product stock_quantity is a projection from inventory_balances';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_stock_quantity_guard ON public.products;
CREATE TRIGGER products_stock_quantity_guard
  BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_product_stock_quantity_change();

CREATE OR REPLACE FUNCTION public.sync_product_stock_quantity(p_product_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('app.inventory_workflow', 'on', true);

  UPDATE public.products
  SET stock_quantity = COALESCE((
    SELECT SUM(quantity_on_hand)
    FROM public.inventory_balances
    WHERE product_id = p_product_id
  ), 0)
  WHERE id = p_product_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_inventory_receipt(
  p_warehouse_id UUID,
  p_product_id UUID,
  p_batch_no TEXT,
  p_expiry_date DATE,
  p_quantity NUMERIC,
  p_unit_cost NUMERIC
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  normalized_batch TEXT := COALESCE(NULLIF(trim(p_batch_no), ''), 'UNBATCHED');
  normalized_expiry DATE := COALESCE(p_expiry_date, DATE '9999-12-31');
BEGIN
  PERFORM set_config('app.inventory_workflow', 'on', true);

  INSERT INTO public.inventory_balances (
    warehouse_id, product_id, batch_no, expiry_date, quantity_on_hand, reserved_qty, average_unit_cost, inventory_value
  )
  VALUES (
    p_warehouse_id,
    p_product_id,
    normalized_batch,
    normalized_expiry,
    p_quantity,
    0,
    COALESCE(p_unit_cost, 0),
    round(p_quantity * COALESCE(p_unit_cost, 0), 2)
  )
  ON CONFLICT (warehouse_id, product_id, batch_no, expiry_date)
  DO UPDATE SET
    quantity_on_hand = public.inventory_balances.quantity_on_hand + EXCLUDED.quantity_on_hand,
    average_unit_cost = CASE
      WHEN public.inventory_balances.quantity_on_hand + EXCLUDED.quantity_on_hand = 0 THEN 0
      ELSE round((public.inventory_balances.inventory_value + EXCLUDED.inventory_value) / (public.inventory_balances.quantity_on_hand + EXCLUDED.quantity_on_hand), 4)
    END,
    inventory_value = round(public.inventory_balances.inventory_value + EXCLUDED.inventory_value, 2),
    updated_at = now();

  PERFORM public.sync_legacy_inventory_projection(p_warehouse_id, p_product_id, normalized_batch, normalized_expiry);
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_sales_order(p_sales_order_id UUID, p_warehouse_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  so public.sales_orders%ROWTYPE;
  profile public.customer_credit_profiles%ROWTYPE;
  order_item RECORD;
  stock_row RECORD;
  remaining NUMERIC(18,3);
  allocate_qty NUMERIC(18,3);
  projected_debt NUMERIC(18,2);
BEGIN
  PERFORM public.assert_sales_write_permission();
  PERFORM set_config('app.inventory_workflow', 'on', true);

  SELECT * INTO so FROM public.sales_orders WHERE id = p_sales_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order not found';
  END IF;
  IF so.status = 'CONFIRMED' THEN
    RETURN;
  END IF;
  IF so.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Sales order is not in draft status';
  END IF;

  PERFORM public.assert_customer_access(so.customer_id);

  IF NOT EXISTS (SELECT 1 FROM public.sales_order_items WHERE sales_order_id = so.id) THEN
    RAISE EXCEPTION 'Sales order must have at least one item';
  END IF;

  PERFORM public.ensure_customer_credit_profile(so.customer_id);
  SELECT * INTO profile FROM public.customer_credit_profiles WHERE customer_id = so.customer_id FOR UPDATE;
  projected_debt := COALESCE(profile.current_debt, 0) + so.total_amount;

  IF profile.blocked OR (profile.credit_limit > 0 AND projected_debt > profile.credit_limit) THEN
    INSERT INTO public.credit_check_logs (
      customer_id, sales_order_id, current_debt, new_order_amount, projected_debt, credit_limit, result, note
    ) VALUES (
      so.customer_id,
      so.id,
      COALESCE(profile.current_debt, 0),
      so.total_amount,
      projected_debt,
      profile.credit_limit,
      CASE WHEN profile.blocked THEN 'BLOCKED' ELSE 'WARNING' END,
      'Sales order failed credit check before stock reservation'
    );
    RAISE EXCEPTION 'Customer is blocked or over credit limit';
  END IF;

  FOR order_item IN
    SELECT soi.*, p.name AS product_name
    FROM public.sales_order_items soi
    JOIN public.products p ON p.id = soi.product_id
    WHERE soi.sales_order_id = so.id
    ORDER BY soi.id
  LOOP
    remaining := COALESCE(order_item.base_quantity, order_item.quantity);

    IF public.available_stock(p_warehouse_id, order_item.product_id) < remaining THEN
      RAISE EXCEPTION 'Not enough available stock for %', order_item.product_name;
    END IF;

    FOR stock_row IN
      SELECT *
      FROM public.inventory_balances
      WHERE warehouse_id = p_warehouse_id
        AND product_id = order_item.product_id
        AND quantity_on_hand - reserved_qty > 0
      ORDER BY expiry_date NULLS LAST, batch_no, updated_at
      FOR UPDATE
    LOOP
      EXIT WHEN remaining <= 0;
      allocate_qty := LEAST(remaining, stock_row.quantity_on_hand - stock_row.reserved_qty);

      UPDATE public.inventory_balances
      SET reserved_qty = reserved_qty + allocate_qty,
          updated_at = now()
      WHERE id = stock_row.id;

      INSERT INTO public.stock_reservations (
        sales_order_id, sales_order_item_id, warehouse_id, product_id, batch_no, expiry_date, reserved_qty
      ) VALUES (
        so.id, order_item.id, p_warehouse_id, order_item.product_id, stock_row.batch_no, stock_row.expiry_date, allocate_qty
      );

      PERFORM public.sync_legacy_inventory_projection(stock_row.warehouse_id, stock_row.product_id, stock_row.batch_no, stock_row.expiry_date);
      remaining := remaining - allocate_qty;
    END LOOP;

    IF remaining > 0 THEN
      RAISE EXCEPTION 'Unable to reserve full quantity for %', order_item.product_name;
    END IF;
  END LOOP;

  PERFORM set_config('app.sales_workflow', 'on', true);
  UPDATE public.sales_orders
  SET status = 'CONFIRMED',
      reserved_warehouse_id = p_warehouse_id,
      confirmed_at = now()
  WHERE id = so.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.post_goods_receipt(p_grn_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  grn public.goods_receipt_notes%ROWTYPE;
  invalid_products TEXT;
  missing_batches TEXT;
  is_fully_received BOOLEAN;
  movement_id UUID;
  item RECORD;
  line_uom_id UUID;
  line_rate NUMERIC(24,8);
  base_qty NUMERIC(18,3);
  base_unit_cost NUMERIC(18,4);
BEGIN
  PERFORM public.assert_procurement_write_permission();
  PERFORM set_config('app.inventory_workflow', 'on', true);

  SELECT * INTO grn FROM public.goods_receipt_notes WHERE id = p_grn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Goods receipt not found';
  END IF;
  IF grn.status = 'POSTED' THEN
    RETURN;
  END IF;
  IF grn.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Goods receipt is not in draft status';
  END IF;

  PERFORM 1 FROM public.purchase_orders WHERE id = grn.po_id AND status IN ('APPROVED', 'PARTIALLY_RECEIVED') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PO is not approved for receiving'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.goods_receipt_items WHERE grn_id = grn.id) THEN RAISE EXCEPTION 'Goods receipt must have at least one item'; END IF;

  SELECT string_agg(product_name, ', ') INTO invalid_products FROM (
    SELECT p.name AS product_name
    FROM public.goods_receipt_items gri
    JOIN public.products p ON p.id = gri.product_id
    LEFT JOIN public.purchase_order_items poi ON poi.po_id = grn.po_id AND poi.product_id = gri.product_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(COALESCE(other_gri.base_quantity, other_gri.received_quantity)), 0) AS posted_quantity
      FROM public.goods_receipt_notes other_grn
      JOIN public.goods_receipt_items other_gri ON other_gri.grn_id = other_grn.id
      WHERE other_grn.po_id = grn.po_id AND other_grn.status = 'POSTED' AND other_gri.product_id = gri.product_id
    ) received ON true
    WHERE gri.grn_id = grn.id
      AND (
        poi.id IS NULL
        OR received.posted_quantity + COALESCE(gri.base_quantity, gri.received_quantity) > COALESCE(poi.base_quantity, poi.ordered_quantity)
      )
  ) invalid_lines;
  IF invalid_products IS NOT NULL THEN RAISE EXCEPTION 'Received quantity exceeds PO or item is not on PO: %', invalid_products; END IF;

  SELECT string_agg(p.name, ', ') INTO missing_batches
  FROM public.goods_receipt_items gri
  JOIN public.products p ON p.id = gri.product_id
  WHERE gri.grn_id = grn.id
    AND p.track_batch
    AND NULLIF(trim(COALESCE(gri.batch_no, '')), '') IS NULL;
  IF missing_batches IS NOT NULL THEN
    RAISE EXCEPTION 'Batch number is required for: %', missing_batches;
  END IF;

  INSERT INTO public.stock_movements (code, movement_type, reference_type, reference_id, warehouse_id, posting_date, status, posted_at)
  VALUES (
    'SM-GRN-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6)),
    'PURCHASE_RECEIPT',
    'GOODS_RECEIPT',
    grn.id,
    grn.warehouse_id,
    grn.received_date,
    'POSTED',
    now()
  )
  RETURNING id INTO movement_id;

  FOR item IN
    SELECT gri.*, p.base_uom_id, p.purchase_uom_id, p.track_batch, COALESCE(poi.unit_price, gri.estimated_unit_cost, 0) AS input_unit_cost
    FROM public.goods_receipt_items gri
    JOIN public.products p ON p.id = gri.product_id
    LEFT JOIN public.purchase_order_items poi ON poi.po_id = grn.po_id AND poi.product_id = gri.product_id
    WHERE gri.grn_id = grn.id
    ORDER BY gri.id
  LOOP
    line_uom_id := COALESCE(item.uom_id, item.purchase_uom_id, item.base_uom_id);
    line_rate := public.resolve_product_uom_conversion(item.product_id, line_uom_id, item.base_uom_id);
    base_qty := round(item.received_quantity * line_rate, 3);
    base_unit_cost := CASE WHEN line_rate = 0 THEN 0 ELSE round(COALESCE(item.input_unit_cost, 0) / line_rate, 4) END;

    INSERT INTO public.stock_movement_items (
      movement_id, product_id, batch_no, expiry_date, quantity, unit_cost,
      input_quantity, input_uom_id, conversion_rate, base_quantity, total_cost,
      source_type, source_id, source_line_id
    )
    VALUES (
      movement_id,
      item.product_id,
      COALESCE(NULLIF(trim(item.batch_no), ''), 'UNBATCHED'),
      COALESCE(item.expiry_date, DATE '9999-12-31'),
      base_qty,
      base_unit_cost,
      item.received_quantity,
      line_uom_id,
      line_rate,
      base_qty,
      round(base_qty * base_unit_cost, 2),
      'GOODS_RECEIPT',
      grn.id,
      item.id
    );

    UPDATE public.goods_receipt_items
    SET uom_id = line_uom_id,
        base_quantity = base_qty,
        estimated_unit_cost = COALESCE(estimated_unit_cost, item.input_unit_cost)
    WHERE id = item.id;

    PERFORM public.apply_inventory_receipt(
      grn.warehouse_id,
      item.product_id,
      COALESCE(NULLIF(trim(item.batch_no), ''), 'UNBATCHED'),
      COALESCE(item.expiry_date, DATE '9999-12-31'),
      base_qty,
      base_unit_cost
    );
  END LOOP;

  SELECT bool_and(COALESCE(received_quantity, 0) >= COALESCE(base_ordered_quantity, 0)) INTO is_fully_received
  FROM public.purchase_order_items poi
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(COALESCE(gri.base_quantity, gri.received_quantity)), 0) AS received_quantity
    FROM public.goods_receipt_notes posted_grn
    JOIN public.goods_receipt_items gri ON gri.grn_id = posted_grn.id
    WHERE posted_grn.po_id = grn.po_id
      AND (posted_grn.status = 'POSTED' OR posted_grn.id = grn.id)
      AND gri.product_id = poi.product_id
  ) totals ON true
  CROSS JOIN LATERAL (
    SELECT COALESCE(poi.base_quantity, poi.ordered_quantity) AS base_ordered_quantity
  ) ordered;

  PERFORM set_config('app.procurement_workflow', 'on', true);
  UPDATE public.goods_receipt_notes SET status = 'POSTED', stock_movement_id = movement_id WHERE id = grn.id;
  UPDATE public.purchase_orders SET status = CASE WHEN is_fully_received THEN 'RECEIVED' ELSE 'PARTIALLY_RECEIVED' END WHERE id = grn.po_id;
  INSERT INTO public.procurement_audit_logs(entity_type, entity_id, action) VALUES ('GOODS_RECEIPT', grn.id, 'POSTED');
END;
$$;

CREATE OR REPLACE FUNCTION public.post_delivery_order(p_delivery_order_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  delivery public.delivery_orders%ROWTYPE;
  item RECORD;
  movement_id UUID;
  all_delivered BOOLEAN;
  line_conversion NUMERIC(24,8);
BEGIN
  PERFORM public.assert_delivery_write_permission();
  PERFORM set_config('app.inventory_workflow', 'on', true);

  SELECT * INTO delivery FROM public.delivery_orders WHERE id = p_delivery_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery order not found';
  END IF;
  IF delivery.status = 'POSTED' THEN
    RETURN;
  END IF;
  IF delivery.status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Delivery order is not in draft status';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.delivery_order_items WHERE delivery_order_id = delivery.id) THEN
    RAISE EXCEPTION 'Delivery order must have at least one item';
  END IF;

  INSERT INTO public.stock_movements (code, movement_type, reference_type, reference_id, warehouse_id, posting_date, status, posted_at)
  VALUES (
    'SM-DO-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6)),
    'SALES_DELIVERY',
    'DELIVERY_ORDER',
    delivery.id,
    delivery.warehouse_id,
    delivery.delivery_date,
    'POSTED',
    now()
  )
  RETURNING id INTO movement_id;

  FOR item IN
    SELECT doi.*, sr.reserved_qty, sr.fulfilled_qty, soi.input_uom_id, soi.conversion_rate AS soi_conversion_rate
    FROM public.delivery_order_items doi
    JOIN public.stock_reservations sr ON sr.id = doi.stock_reservation_id
    JOIN public.sales_order_items soi ON soi.id = doi.sales_order_item_id
    WHERE doi.delivery_order_id = delivery.id
    ORDER BY doi.id
    FOR UPDATE OF sr, soi
  LOOP
    IF item.delivered_qty <= 0 OR item.delivered_qty > item.reserved_qty - item.fulfilled_qty THEN
      RAISE EXCEPTION 'Delivered quantity exceeds reservation';
    END IF;

    line_conversion := COALESCE(NULLIF(item.soi_conversion_rate, 0), 1);

    PERFORM 1
    FROM public.inventory_balances
    WHERE warehouse_id = delivery.warehouse_id
      AND product_id = item.product_id
      AND batch_no = item.batch_no
      AND expiry_date = item.expiry_date
      AND quantity_on_hand >= item.delivered_qty
      AND reserved_qty >= item.delivered_qty
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Reserved stock is no longer available';
    END IF;

    UPDATE public.inventory_balances
    SET quantity_on_hand = quantity_on_hand - item.delivered_qty,
        reserved_qty = reserved_qty - item.delivered_qty,
        inventory_value = GREATEST(inventory_value - round(item.delivered_qty * average_unit_cost, 2), 0),
        updated_at = now()
    WHERE warehouse_id = delivery.warehouse_id
      AND product_id = item.product_id
      AND batch_no = item.batch_no
      AND expiry_date = item.expiry_date;

    UPDATE public.stock_reservations
    SET fulfilled_qty = fulfilled_qty + item.delivered_qty,
        status = CASE
          WHEN fulfilled_qty + item.delivered_qty >= reserved_qty THEN 'FULFILLED'
          ELSE 'PARTIALLY_FULFILLED'
        END
    WHERE id = item.stock_reservation_id;

    UPDATE public.sales_order_items
    SET delivered_base_qty = delivered_base_qty + item.delivered_qty,
        delivered_qty = delivered_qty + round(item.delivered_qty / line_conversion, 3)
    WHERE id = item.sales_order_item_id;

    INSERT INTO public.stock_movement_items (
      movement_id, product_id, batch_no, expiry_date, quantity,
      input_quantity, input_uom_id, conversion_rate, base_quantity,
      source_type, source_id, source_line_id
    )
    VALUES (
      movement_id,
      item.product_id,
      item.batch_no,
      item.expiry_date,
      -item.delivered_qty,
      round(item.delivered_qty / line_conversion, 3),
      item.input_uom_id,
      line_conversion,
      -item.delivered_qty,
      'DELIVERY_ORDER',
      delivery.id,
      item.id
    );

    UPDATE public.delivery_order_items SET base_quantity = item.delivered_qty WHERE id = item.id;
    PERFORM public.sync_legacy_inventory_projection(delivery.warehouse_id, item.product_id, item.batch_no, item.expiry_date);
  END LOOP;

  SELECT bool_and(COALESCE(delivered_base_qty, delivered_qty) >= COALESCE(base_quantity, quantity)) INTO all_delivered
  FROM public.sales_order_items
  WHERE sales_order_id = delivery.sales_order_id;

  PERFORM set_config('app.sales_workflow', 'on', true);

  UPDATE public.delivery_orders
  SET status = 'POSTED',
      stock_movement_id = movement_id,
      posted_at = now()
  WHERE id = delivery.id;

  UPDATE public.sales_orders
  SET status = CASE WHEN all_delivered THEN 'DELIVERED' ELSE 'PARTIALLY_DELIVERED' END
  WHERE id = delivery.sales_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_sales_invoice_from_delivery(p_delivery_order_id UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  delivery public.delivery_orders%ROWTYPE;
  so public.sales_orders%ROWTYPE;
  invoice_id UUID;
BEGIN
  PERFORM public.assert_sales_write_permission();

  SELECT * INTO delivery FROM public.delivery_orders WHERE id = p_delivery_order_id AND status = 'POSTED' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery order must be posted before invoicing';
  END IF;

  SELECT id INTO invoice_id
  FROM public.sales_invoices
  WHERE delivery_order_id = delivery.id AND status <> 'VOID'
  LIMIT 1;
  IF invoice_id IS NOT NULL THEN
    RETURN invoice_id;
  END IF;

  SELECT * INTO so FROM public.sales_orders WHERE id = delivery.sales_order_id FOR UPDATE;
  PERFORM public.assert_customer_access(so.customer_id);

  INSERT INTO public.sales_invoices (code, customer_id, sales_order_id, delivery_order_id, invoice_date, due_date)
  VALUES (
    'SI-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6)),
    so.customer_id,
    so.id,
    delivery.id,
    delivery.delivery_date,
    NULL
  )
  RETURNING id INTO invoice_id;

  INSERT INTO public.sales_invoice_items (
    sales_invoice_id, product_id, quantity, uom_id, unit_price, vat_rate, line_amount
  )
  SELECT
    invoice_id,
    soi.product_id,
    round(SUM(doi.delivered_qty / COALESCE(NULLIF(soi.conversion_rate, 0), 1)), 3),
    soi.uom_id,
    soi.unit_price,
    soi.vat_rate,
    round(SUM(doi.delivered_qty / COALESCE(NULLIF(soi.conversion_rate, 0), 1)) * soi.unit_price - (SUM(doi.delivered_qty / COALESCE(NULLIF(soi.conversion_rate, 0), 1)) / soi.quantity * soi.discount_amount), 2)
  FROM public.delivery_order_items doi
  JOIN public.sales_order_items soi ON soi.id = doi.sales_order_item_id
  WHERE doi.delivery_order_id = delivery.id
  GROUP BY soi.product_id, soi.uom_id, soi.unit_price, soi.vat_rate, soi.discount_amount, soi.quantity;

  RETURN invoice_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.available_stock(p_warehouse_id UUID, p_product_id UUID)
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(SUM(available_qty), 0)
  FROM public.inventory_balances
  WHERE warehouse_id = p_warehouse_id
    AND product_id = p_product_id;
$$;

CREATE OR REPLACE VIEW public.sales_stock_availability
WITH (security_invoker = true) AS
SELECT
  ib.warehouse_id,
  w.name AS warehouse_name,
  ib.product_id,
  p.name AS product_name,
  COALESCE(u.code, p.unit) AS unit,
  SUM(ib.quantity_on_hand) AS quantity_on_hand,
  SUM(ib.reserved_qty) AS reserved_qty,
  SUM(ib.available_qty) AS available_qty
FROM public.inventory_balances ib
JOIN public.warehouses w ON w.id = ib.warehouse_id
JOIN public.products p ON p.id = ib.product_id
LEFT JOIN public.uoms u ON u.id = p.base_uom_id
GROUP BY ib.warehouse_id, w.name, ib.product_id, p.name, p.unit, u.code;

DO $$
DECLARE
  created_opening_items INTEGER := 0;
  movement_count INTEGER := 0;
  unmapped_uoms INTEGER := 0;
BEGIN
  PERFORM set_config('app.inventory_workflow', 'on', true);

  INSERT INTO public.stock_movements (code, movement_type, reference_type, reference_id, warehouse_id, posting_date, status, posted_at)
  SELECT
    'SM-OPEN-' || upper(substr(ib.warehouse_id::text, 1, 8)),
    'ADJUSTMENT',
    'LEGACY_INVENTORY_BALANCE',
    ib.warehouse_id,
    ib.warehouse_id,
    CURRENT_DATE,
    'POSTED',
    now()
  FROM public.inventory_balances ib
  WHERE ib.quantity_on_hand > 0
    AND NOT EXISTS (
      SELECT 1
      FROM public.stock_movement_items smi
      JOIN public.stock_movements sm ON sm.id = smi.movement_id
      WHERE sm.warehouse_id = ib.warehouse_id
        AND smi.product_id = ib.product_id
        AND smi.batch_no = ib.batch_no
        AND smi.expiry_date = ib.expiry_date
    )
  GROUP BY ib.warehouse_id
  ON CONFLICT DO NOTHING;

  INSERT INTO public.stock_movement_items (
    movement_id, product_id, batch_no, expiry_date, quantity, unit_cost,
    input_quantity, input_uom_id, conversion_rate, base_quantity, total_cost,
    source_type, source_id, source_line_id
  )
  SELECT
    sm.id,
    ib.product_id,
    ib.batch_no,
    ib.expiry_date,
    ib.quantity_on_hand,
    ib.average_unit_cost,
    ib.quantity_on_hand,
    p.base_uom_id,
    1,
    ib.quantity_on_hand,
    ib.inventory_value,
    'LEGACY_INVENTORY_BALANCE',
    ib.warehouse_id,
    ib.id
  FROM public.inventory_balances ib
  JOIN public.products p ON p.id = ib.product_id
  JOIN public.stock_movements sm
    ON sm.movement_type = 'ADJUSTMENT'
   AND sm.reference_type = 'LEGACY_INVENTORY_BALANCE'
   AND sm.reference_id = ib.warehouse_id
   AND sm.status = 'POSTED'
  WHERE ib.quantity_on_hand > 0
    AND NOT EXISTS (
      SELECT 1
      FROM public.stock_movement_items smi
      WHERE smi.source_type = 'LEGACY_INVENTORY_BALANCE'
        AND smi.source_line_id = ib.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.stock_movement_items existing
      JOIN public.stock_movements existing_sm ON existing_sm.id = existing.movement_id
      WHERE existing_sm.warehouse_id = ib.warehouse_id
        AND existing.product_id = ib.product_id
        AND existing.batch_no = ib.batch_no
        AND existing.expiry_date = ib.expiry_date
        AND existing.source_type IS DISTINCT FROM 'LEGACY_INVENTORY_BALANCE'
    );
  GET DIAGNOSTICS created_opening_items = ROW_COUNT;

  SELECT count(*) INTO movement_count FROM public.stock_movement_items;
  SELECT count(*) INTO unmapped_uoms FROM public.products p JOIN public.uoms u ON u.id = p.base_uom_id WHERE u.dimension = 'UNKNOWN';

  RAISE NOTICE 'Product/UOM/inventory backfill: movement_items=%, opening_items_created=%, products_with_unknown_uom_dimension=%',
    movement_count, created_opening_items, unmapped_uoms;
END $$;

CREATE OR REPLACE VIEW public.inventory_movement_balance_reconciliation
WITH (security_invoker = true) AS
WITH movement_totals AS (
  SELECT
    sm.warehouse_id,
    smi.product_id,
    smi.batch_no,
    smi.expiry_date,
    round(COALESCE(SUM(smi.quantity), 0), 3) AS movement_quantity
  FROM public.stock_movements sm
  JOIN public.stock_movement_items smi ON smi.movement_id = sm.id
  WHERE sm.status = 'POSTED'
  GROUP BY sm.warehouse_id, smi.product_id, smi.batch_no, smi.expiry_date
),
balance_totals AS (
  SELECT
    warehouse_id,
    product_id,
    batch_no,
    expiry_date,
    round(quantity_on_hand, 3) AS balance_quantity,
    round(reserved_qty, 3) AS reserved_quantity
  FROM public.inventory_balances
)
SELECT
  COALESCE(b.warehouse_id, m.warehouse_id) AS warehouse_id,
  COALESCE(b.product_id, m.product_id) AS product_id,
  COALESCE(b.batch_no, m.batch_no) AS batch_no,
  COALESCE(b.expiry_date, m.expiry_date) AS expiry_date,
  COALESCE(b.balance_quantity, 0) AS balance_quantity,
  COALESCE(m.movement_quantity, 0) AS movement_quantity,
  COALESCE(b.reserved_quantity, 0) AS reserved_quantity,
  round(COALESCE(b.balance_quantity, 0) - COALESCE(m.movement_quantity, 0), 3) AS quantity_delta
FROM balance_totals b
FULL JOIN movement_totals m
  ON m.warehouse_id = b.warehouse_id
 AND m.product_id = b.product_id
 AND m.batch_no = b.batch_no
 AND m.expiry_date = b.expiry_date
WHERE round(COALESCE(b.balance_quantity, 0) - COALESCE(m.movement_quantity, 0), 3) <> 0;

CREATE OR REPLACE VIEW public.legacy_inventory_stock_reconciliation
WITH (security_invoker = true) AS
SELECT
  p.id AS product_id,
  p.name AS product_name,
  COALESCE(u.code, p.unit) AS base_uom,
  p.stock_quantity AS product_stock_quantity,
  COALESCE(SUM(ib.quantity_on_hand), 0) AS balance_quantity,
  COALESCE(SUM(legacy.quantity_on_hand), 0) AS legacy_stock_quantity,
  round(p.stock_quantity - COALESCE(SUM(ib.quantity_on_hand), 0), 3) AS product_balance_delta,
  round(COALESCE(SUM(legacy.quantity_on_hand), 0) - COALESCE(SUM(ib.quantity_on_hand), 0), 3) AS legacy_balance_delta
FROM public.products p
LEFT JOIN public.uoms u ON u.id = p.base_uom_id
LEFT JOIN public.inventory_balances ib ON ib.product_id = p.id
LEFT JOIN public.inventory_stocks legacy
  ON legacy.product_id = p.id
 AND legacy.warehouse_id = ib.warehouse_id
 AND legacy.batch_no = ib.batch_no
 AND legacy.expiry_date = ib.expiry_date
GROUP BY p.id, p.name, p.unit, u.code, p.stock_quantity
HAVING round(p.stock_quantity - COALESCE(SUM(ib.quantity_on_hand), 0), 3) <> 0
    OR round(COALESCE(SUM(legacy.quantity_on_hand), 0) - COALESCE(SUM(ib.quantity_on_hand), 0), 3) <> 0;

ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uoms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uom_conversions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Catalog categories read" ON public.product_categories;
CREATE POLICY "Catalog categories read" ON public.product_categories
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Catalog uoms read" ON public.uoms;
CREATE POLICY "Catalog uoms read" ON public.uoms
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Catalog uom conversions read" ON public.uom_conversions;
CREATE POLICY "Catalog uom conversions read" ON public.uom_conversions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Catalog categories write" ON public.product_categories;
CREATE POLICY "Catalog categories write" ON public.product_categories
  FOR ALL TO authenticated
  USING (public.has_permission('PROCUREMENT', 'WRITE'))
  WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));

DROP POLICY IF EXISTS "Catalog uoms write" ON public.uoms;
CREATE POLICY "Catalog uoms write" ON public.uoms
  FOR ALL TO authenticated
  USING (public.has_permission('PROCUREMENT', 'WRITE'))
  WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));

DROP POLICY IF EXISTS "Catalog uom conversions write" ON public.uom_conversions;
CREATE POLICY "Catalog uom conversions write" ON public.uom_conversions
  FOR ALL TO authenticated
  USING (public.has_permission('PROCUREMENT', 'WRITE'))
  WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE'));

GRANT SELECT ON public.product_categories, public.uoms, public.uom_conversions TO authenticated;
GRANT SELECT ON public.inventory_movement_balance_reconciliation, public.legacy_inventory_stock_reconciliation TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_uom_from_legacy(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_product_uom_conversion(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_legacy_inventory_projection(UUID, UUID, TEXT, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_inventory_receipt(UUID, UUID, TEXT, DATE, NUMERIC, NUMERIC) TO authenticated;

COMMENT ON COLUMN public.products.stock_quantity IS
  'Legacy read projection synchronized from inventory_balances. Do not write directly.';

COMMENT ON TABLE public.inventory_balances IS
  'Current inventory projection maintained by stock workflow functions; stock_movements/stock_movement_items are the posting ledger.';

COMMENT ON VIEW public.inventory_movement_balance_reconciliation IS
  'Rows where posted movement totals do not equal inventory_balances. Review before creating manual adjustment movements.';

COMMENT ON VIEW public.legacy_inventory_stock_reconciliation IS
  'Rows where legacy products.stock_quantity or inventory_stocks differ from inventory_balances.';
