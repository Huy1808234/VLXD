-- Sales, reservation, delivery, inventory OUT and VAT output workflow.

INSERT INTO public.permissions (module_name, action, description) VALUES
  ('SALES', 'READ', 'View sales orders, reservations, deliveries and sales invoices'),
  ('SALES', 'WRITE', 'Create and post sales workflow documents'),
  ('DELIVERY', 'READ', 'View delivery orders and stock issue status'),
  ('DELIVERY', 'WRITE', 'Create and post delivery orders')
ON CONFLICT (module_name, action) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE p.module_name IN ('SALES', 'DELIVERY')
  AND r.name IN ('Admin', 'Sales')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE p.module_name = 'DELIVERY'
  AND r.name = 'ThuKho'
ON CONFLICT DO NOTHING;

DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.name = 'Sales'
  AND p.module_name = 'RECEIVABLES'
  AND p.action IN ('WRITE', 'APPROVE');

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS vat_rate NUMERIC(5,2) NOT NULL DEFAULT 10;

ALTER TABLE public.inventory_stocks
  ADD COLUMN IF NOT EXISTS reserved_quantity NUMERIC(18,3) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.inventory_balances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  batch_no TEXT NOT NULL DEFAULT 'UNBATCHED',
  expiry_date DATE NOT NULL DEFAULT DATE '9999-12-31',
  quantity_on_hand NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  reserved_qty NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (warehouse_id, product_id, batch_no, expiry_date),
  CHECK (reserved_qty <= quantity_on_hand)
);

INSERT INTO public.inventory_balances (warehouse_id, product_id, batch_no, expiry_date, quantity_on_hand, reserved_qty)
SELECT warehouse_id, product_id, batch_no, expiry_date, quantity_on_hand, COALESCE(reserved_quantity, 0)
FROM public.inventory_stocks
ON CONFLICT (warehouse_id, product_id, batch_no, expiry_date)
DO UPDATE SET
  quantity_on_hand = EXCLUDED.quantity_on_hand,
  reserved_qty = LEAST(public.inventory_balances.quantity_on_hand, EXCLUDED.reserved_qty),
  updated_at = now();

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('PURCHASE_RECEIPT', 'SALES_DELIVERY', 'SALES_RETURN', 'STOCK_TRANSFER', 'SHRINKAGE', 'STOCK_COUNT', 'ADJUSTMENT')),
  reference_type TEXT,
  reference_id UUID,
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  posting_date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('DRAFT', 'POSTED', 'VOID')),
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stock_movement_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_id UUID NOT NULL REFERENCES public.stock_movements(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  batch_no TEXT NOT NULL DEFAULT 'UNBATCHED',
  expiry_date DATE NOT NULL DEFAULT DATE '9999-12-31',
  quantity NUMERIC(18,3) NOT NULL,
  unit_cost NUMERIC(18,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.sales_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  project_id UUID,
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  delivery_address TEXT,
  salesperson_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  reserved_warehouse_id UUID REFERENCES public.warehouses(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CONFIRMED', 'PARTIALLY_DELIVERED', 'DELIVERED', 'CANCELLED')),
  total_before_tax NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (total_before_tax >= 0),
  vat_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  total_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  created_by UUID DEFAULT auth.uid(),
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (total_amount = total_before_tax + vat_amount)
);

CREATE TABLE IF NOT EXISTS public.sales_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sales_order_id UUID NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id),
  quantity NUMERIC(18,3) NOT NULL CHECK (quantity > 0),
  uom_id TEXT,
  unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
  vat_rate NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (vat_rate >= 0),
  discount_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  line_amount NUMERIC(18,2) NOT NULL CHECK (line_amount >= 0),
  delivered_qty NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (delivered_qty >= 0),
  UNIQUE (sales_order_id, product_id),
  CHECK (delivered_qty <= quantity)
);

CREATE TABLE IF NOT EXISTS public.stock_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sales_order_id UUID NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  sales_order_item_id UUID NOT NULL REFERENCES public.sales_order_items(id) ON DELETE CASCADE,
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  batch_no TEXT NOT NULL DEFAULT 'UNBATCHED',
  expiry_date DATE NOT NULL DEFAULT DATE '9999-12-31',
  reserved_qty NUMERIC(18,3) NOT NULL CHECK (reserved_qty > 0),
  fulfilled_qty NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (fulfilled_qty >= 0),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (fulfilled_qty <= reserved_qty)
);

CREATE TABLE IF NOT EXISTS public.delivery_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  sales_order_id UUID NOT NULL REFERENCES public.sales_orders(id),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  delivery_date DATE NOT NULL DEFAULT CURRENT_DATE,
  vehicle_id UUID,
  driver_id UUID,
  receiver_name TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'POSTED', 'VOID')),
  stock_movement_id UUID REFERENCES public.stock_movements(id) ON DELETE SET NULL,
  created_by UUID DEFAULT auth.uid(),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.delivery_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_order_id UUID NOT NULL REFERENCES public.delivery_orders(id) ON DELETE CASCADE,
  sales_order_item_id UUID NOT NULL REFERENCES public.sales_order_items(id),
  stock_reservation_id UUID NOT NULL REFERENCES public.stock_reservations(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  batch_no TEXT NOT NULL DEFAULT 'UNBATCHED',
  expiry_date DATE NOT NULL DEFAULT DATE '9999-12-31',
  planned_qty NUMERIC(18,3) NOT NULL CHECK (planned_qty > 0),
  delivered_qty NUMERIC(18,3) NOT NULL CHECK (delivered_qty > 0)
);

CREATE TABLE IF NOT EXISTS public.delivery_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_order_id UUID NOT NULL REFERENCES public.delivery_orders(id) ON DELETE CASCADE,
  receiver_name TEXT,
  received_at TIMESTAMPTZ,
  photo_url TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.sales_invoices
  ADD COLUMN IF NOT EXISTS delivery_order_id UUID REFERENCES public.delivery_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vat_invoice_id UUID REFERENCES public.vat_invoices(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS sales_invoices_delivery_unique_idx
  ON public.sales_invoices(delivery_order_id)
  WHERE delivery_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS inventory_balances_lookup_idx ON public.inventory_balances(warehouse_id, product_id, batch_no, expiry_date);
CREATE INDEX IF NOT EXISTS stock_reservations_order_idx ON public.stock_reservations(sales_order_id, status);
CREATE INDEX IF NOT EXISTS delivery_orders_sales_order_idx ON public.delivery_orders(sales_order_id, status);
CREATE INDEX IF NOT EXISTS sales_orders_customer_status_idx ON public.sales_orders(customer_id, status, order_date DESC);

CREATE OR REPLACE FUNCTION public.sync_product_stock_quantity(p_product_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.products
  SET stock_quantity = COALESCE((
    SELECT SUM(quantity_on_hand)
    FROM public.inventory_balances
    WHERE product_id = p_product_id
  ), 0)
  WHERE id = p_product_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_sales_write_permission()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_permission('SALES', 'WRITE') THEN
    RAISE EXCEPTION 'You do not have permission to write sales documents';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_delivery_write_permission()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (
    public.has_permission('DELIVERY', 'WRITE')
    OR public.has_permission('INVENTORY', 'WRITE')
    OR public.has_permission('SALES', 'WRITE')
  ) THEN
    RAISE EXCEPTION 'You do not have permission to post deliveries';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.available_stock(p_warehouse_id UUID, p_product_id UUID)
RETURNS NUMERIC
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(SUM(quantity_on_hand - reserved_qty), 0)
  FROM public.inventory_balances
  WHERE warehouse_id = p_warehouse_id
    AND product_id = p_product_id;
$$;

CREATE OR REPLACE FUNCTION public.recalculate_sales_order_total()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_order UUID;
  before_tax NUMERIC(18,2);
  vat_total NUMERIC(18,2);
BEGIN
  target_order := COALESCE(NEW.sales_order_id, OLD.sales_order_id);

  SELECT
    COALESCE(SUM(line_amount), 0),
    COALESCE(SUM(line_amount * vat_rate / 100), 0)
  INTO before_tax, vat_total
  FROM public.sales_order_items
  WHERE sales_order_id = target_order;

  PERFORM set_config('app.sales_workflow', 'on', true);

  UPDATE public.sales_orders
  SET total_before_tax = round(before_tax, 2),
      vat_amount = round(vat_total, 2),
      total_amount = round(before_tax + vat_total, 2)
  WHERE id = target_order AND status = 'DRAFT';

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS sales_order_items_recalculate_total ON public.sales_order_items;
CREATE TRIGGER sales_order_items_recalculate_total
  AFTER INSERT OR UPDATE OR DELETE ON public.sales_order_items
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_sales_order_total();

CREATE OR REPLACE FUNCTION public.prevent_direct_sales_order_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.sales_workflow', true) IS DISTINCT FROM 'on'
    AND (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.reserved_warehouse_id IS DISTINCT FROM OLD.reserved_warehouse_id
      OR NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
      OR NEW.total_before_tax IS DISTINCT FROM OLD.total_before_tax
      OR NEW.vat_amount IS DISTINCT FROM OLD.vat_amount
      OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
      OR (OLD.status <> 'DRAFT' AND (
        NEW.customer_id IS DISTINCT FROM OLD.customer_id
        OR NEW.order_date IS DISTINCT FROM OLD.order_date
        OR NEW.delivery_address IS DISTINCT FROM OLD.delivery_address
        OR NEW.salesperson_id IS DISTINCT FROM OLD.salesperson_id
      ))
    )
  THEN
    RAISE EXCEPTION 'Sales order status and totals can only be changed by workflow actions';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sales_orders_workflow_guard ON public.sales_orders;
CREATE TRIGGER sales_orders_workflow_guard
  BEFORE UPDATE ON public.sales_orders
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_sales_order_change();

CREATE OR REPLACE FUNCTION public.prevent_locked_sales_order_item_change()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  order_status TEXT;
  order_id UUID;
BEGIN
  order_id := COALESCE(NEW.sales_order_id, OLD.sales_order_id);
  SELECT status INTO order_status FROM public.sales_orders WHERE id = order_id;
  IF order_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Cannot change sales order items after confirmation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS sales_order_items_lock_guard ON public.sales_order_items;
CREATE TRIGGER sales_order_items_lock_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.sales_order_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_sales_order_item_change();

CREATE OR REPLACE FUNCTION public.prevent_direct_delivery_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.sales_workflow', true) IS DISTINCT FROM 'on'
    AND (
      NEW.status IS DISTINCT FROM OLD.status
      OR NEW.stock_movement_id IS DISTINCT FROM OLD.stock_movement_id
      OR NEW.posted_at IS DISTINCT FROM OLD.posted_at
      OR (OLD.status <> 'DRAFT' AND (
        NEW.sales_order_id IS DISTINCT FROM OLD.sales_order_id
        OR NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id
        OR NEW.delivery_date IS DISTINCT FROM OLD.delivery_date
        OR NEW.receiver_name IS DISTINCT FROM OLD.receiver_name
      ))
    )
  THEN
    RAISE EXCEPTION 'Delivery status can only be changed by workflow actions';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS delivery_orders_workflow_guard ON public.delivery_orders;
CREATE TRIGGER delivery_orders_workflow_guard
  BEFORE UPDATE ON public.delivery_orders
  FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_delivery_change();

CREATE OR REPLACE FUNCTION public.prevent_locked_delivery_item_change()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  delivery_status TEXT;
  delivery_id UUID;
BEGIN
  delivery_id := COALESCE(NEW.delivery_order_id, OLD.delivery_order_id);
  SELECT status INTO delivery_status FROM public.delivery_orders WHERE id = delivery_id;
  IF delivery_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Cannot change delivery items after stock issue posting';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS delivery_order_items_lock_guard ON public.delivery_order_items;
CREATE TRIGGER delivery_order_items_lock_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.delivery_order_items
  FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_delivery_item_change();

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

  SELECT * INTO so FROM public.sales_orders WHERE id = p_sales_order_id AND status = 'DRAFT' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order not found or not in draft status';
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
    remaining := order_item.quantity;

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

      UPDATE public.inventory_stocks
      SET reserved_quantity = reserved_quantity + allocate_qty,
          updated_at = now()
      WHERE warehouse_id = stock_row.warehouse_id
        AND product_id = stock_row.product_id
        AND batch_no = stock_row.batch_no
        AND expiry_date = stock_row.expiry_date;

      INSERT INTO public.stock_reservations (
        sales_order_id, sales_order_item_id, warehouse_id, product_id, batch_no, expiry_date, reserved_qty
      ) VALUES (
        so.id, order_item.id, p_warehouse_id, order_item.product_id, stock_row.batch_no, stock_row.expiry_date, allocate_qty
      );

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

  INSERT INTO public.credit_check_logs (
    customer_id, sales_order_id, current_debt, new_order_amount, projected_debt, credit_limit, result
  ) VALUES (
    so.customer_id, so.id, COALESCE(profile.current_debt, 0), so.total_amount, projected_debt, profile.credit_limit, 'PASS'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.create_delivery_from_sales_order(
  p_sales_order_id UUID,
  p_delivery_date DATE DEFAULT CURRENT_DATE,
  p_receiver_name TEXT DEFAULT NULL
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  so public.sales_orders%ROWTYPE;
  delivery_id UUID;
BEGIN
  PERFORM public.assert_delivery_write_permission();

  SELECT * INTO so
  FROM public.sales_orders
  WHERE id = p_sales_order_id
    AND status IN ('CONFIRMED', 'PARTIALLY_DELIVERED')
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales order is not ready for delivery';
  END IF;

  IF NOT (public.has_permission('DELIVERY', 'WRITE') OR public.has_permission('INVENTORY', 'WRITE')) THEN
    PERFORM public.assert_customer_access(so.customer_id);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.delivery_orders
    WHERE sales_order_id = so.id
      AND status = 'DRAFT'
  ) THEN
    RAISE EXCEPTION 'Sales order already has a draft delivery order';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.stock_reservations
    WHERE sales_order_id = so.id
      AND status IN ('OPEN', 'PARTIALLY_FULFILLED')
      AND reserved_qty > fulfilled_qty
  ) THEN
    RAISE EXCEPTION 'Sales order has no reserved stock left to deliver';
  END IF;

  INSERT INTO public.delivery_orders (code, sales_order_id, warehouse_id, delivery_date, receiver_name)
  VALUES (
    'DO-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6)),
    so.id,
    so.reserved_warehouse_id,
    p_delivery_date,
    p_receiver_name
  )
  RETURNING id INTO delivery_id;

  INSERT INTO public.delivery_order_items (
    delivery_order_id, sales_order_item_id, stock_reservation_id, product_id, batch_no, expiry_date, planned_qty, delivered_qty
  )
  SELECT
    delivery_id,
    sr.sales_order_item_id,
    sr.id,
    sr.product_id,
    sr.batch_no,
    sr.expiry_date,
    sr.reserved_qty - sr.fulfilled_qty,
    sr.reserved_qty - sr.fulfilled_qty
  FROM public.stock_reservations sr
  WHERE sr.sales_order_id = so.id
    AND sr.status IN ('OPEN', 'PARTIALLY_FULFILLED')
    AND sr.reserved_qty > sr.fulfilled_qty;

  RETURN delivery_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.post_delivery_order(p_delivery_order_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  delivery public.delivery_orders%ROWTYPE;
  item RECORD;
  movement_id UUID;
  all_delivered BOOLEAN;
BEGIN
  PERFORM public.assert_delivery_write_permission();

  SELECT * INTO delivery FROM public.delivery_orders WHERE id = p_delivery_order_id AND status = 'DRAFT' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery order not found or already posted';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.delivery_order_items WHERE delivery_order_id = delivery.id) THEN
    RAISE EXCEPTION 'Delivery order must have at least one item';
  END IF;

  INSERT INTO public.stock_movements (code, movement_type, reference_type, reference_id, warehouse_id, posting_date)
  VALUES (
    'SM-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(gen_random_uuid()::text, 1, 6)),
    'SALES_DELIVERY',
    'DELIVERY_ORDER',
    delivery.id,
    delivery.warehouse_id,
    delivery.delivery_date
  )
  RETURNING id INTO movement_id;

  FOR item IN
    SELECT doi.*, sr.reserved_qty, sr.fulfilled_qty
    FROM public.delivery_order_items doi
    JOIN public.stock_reservations sr ON sr.id = doi.stock_reservation_id
    WHERE doi.delivery_order_id = delivery.id
    ORDER BY doi.id
    FOR UPDATE OF sr
  LOOP
    IF item.delivered_qty <= 0 OR item.delivered_qty > item.reserved_qty - item.fulfilled_qty THEN
      RAISE EXCEPTION 'Delivered quantity exceeds reservation';
    END IF;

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
        updated_at = now()
    WHERE warehouse_id = delivery.warehouse_id
      AND product_id = item.product_id
      AND batch_no = item.batch_no
      AND expiry_date = item.expiry_date;

    UPDATE public.inventory_stocks
    SET quantity_on_hand = quantity_on_hand - item.delivered_qty,
        reserved_quantity = reserved_quantity - item.delivered_qty,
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
    SET delivered_qty = delivered_qty + item.delivered_qty
    WHERE id = item.sales_order_item_id;

    INSERT INTO public.stock_movement_items (movement_id, product_id, batch_no, expiry_date, quantity)
    VALUES (movement_id, item.product_id, item.batch_no, item.expiry_date, -item.delivered_qty);

    PERFORM public.sync_product_stock_quantity(item.product_id);
  END LOOP;

  SELECT bool_and(delivered_qty >= quantity) INTO all_delivered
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

  IF EXISTS (SELECT 1 FROM public.sales_invoices WHERE delivery_order_id = delivery.id AND status <> 'VOID') THEN
    RAISE EXCEPTION 'Delivery order already has a sales invoice';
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
    SUM(doi.delivered_qty),
    soi.uom_id,
    soi.unit_price,
    soi.vat_rate,
    round(SUM(doi.delivered_qty) * soi.unit_price - (SUM(doi.delivered_qty) / soi.quantity * soi.discount_amount), 2)
  FROM public.delivery_order_items doi
  JOIN public.sales_order_items soi ON soi.id = doi.sales_order_item_id
  WHERE doi.delivery_order_id = delivery.id
  GROUP BY soi.product_id, soi.uom_id, soi.unit_price, soi.vat_rate, soi.discount_amount;

  RETURN invoice_id;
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
  vat_id UUID;
BEGIN
  PERFORM public.assert_receivables_write_permission();

  SELECT * INTO inv FROM public.sales_invoices WHERE id = p_invoice_id AND status = 'DRAFT' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sales invoice not found or not in draft status';
  END IF;

  PERFORM public.assert_customer_access(inv.customer_id);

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

  SELECT round(COALESCE(SUM(line_amount + line_amount * vat_rate / 100), 0), 2)
  INTO computed_total
  FROM public.sales_invoice_items
  WHERE sales_invoice_id = inv.id;

  IF computed_total <= 0 OR abs(computed_total - inv.total_amount) > 0.01 THEN
    RAISE EXCEPTION 'Sales invoice total does not match detail lines';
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
      'Invoice failed credit check during receivable posting'
    );
    RAISE EXCEPTION 'Customer is blocked or over credit limit';
  END IF;

  INSERT INTO public.vat_invoices (
    invoice_type, customer_id, invoice_no, symbol, issue_date, seller_tax_code, buyer_tax_code,
    total_before_tax, vat_amount, total_amount, verification_status, status, note
  )
  SELECT
    'OUTPUT',
    inv.customer_id,
    inv.code,
    'OUTPUT',
    inv.invoice_date,
    NULL,
    c.tax_code,
    inv.total_before_tax,
    inv.vat_amount,
    inv.total_amount,
    'VERIFIED',
    'VERIFIED',
    'Auto-created from sales invoice ' || inv.code
  FROM public.customers c
  WHERE c.id = inv.customer_id
  RETURNING id INTO vat_id;

  INSERT INTO public.vat_invoice_items (
    vat_invoice_id, product_id, raw_description, quantity, uom_id, unit_price, vat_rate, amount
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

  PERFORM set_config('app.receivables_workflow', 'on', true);

  UPDATE public.sales_invoices
  SET status = 'POSTED',
      due_date = COALESCE(inv.due_date, inv.invoice_date + profile.payment_term_days),
      posted_at = now(),
      vat_invoice_id = vat_id
  WHERE id = inv.id;

  INSERT INTO public.customer_ledger_entries (customer_id, sales_invoice_id, entry_type, debit_amount, entry_date, note)
  VALUES (inv.customer_id, inv.id, 'INVOICE', inv.total_amount, inv.invoice_date, 'Receivable from sales invoice ' || inv.code);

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

CREATE OR REPLACE VIEW public.sales_stock_availability
WITH (security_invoker = true) AS
SELECT
  ib.warehouse_id,
  w.name AS warehouse_name,
  ib.product_id,
  p.name AS product_name,
  p.unit,
  SUM(ib.quantity_on_hand) AS quantity_on_hand,
  SUM(ib.reserved_qty) AS reserved_qty,
  SUM(ib.quantity_on_hand - ib.reserved_qty) AS available_qty
FROM public.inventory_balances ib
JOIN public.warehouses w ON w.id = ib.warehouse_id
JOIN public.products p ON p.id = ib.product_id
GROUP BY ib.warehouse_id, w.name, ib.product_id, p.name, p.unit;

ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movement_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_proofs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Sales read balances" ON public.inventory_balances;
DROP POLICY IF EXISTS "Sales read stock movements" ON public.stock_movements;
DROP POLICY IF EXISTS "Sales read stock movement items" ON public.stock_movement_items;
DROP POLICY IF EXISTS "Scoped sales orders read" ON public.sales_orders;
DROP POLICY IF EXISTS "Scoped sales orders write" ON public.sales_orders;
DROP POLICY IF EXISTS "Scoped sales order items read" ON public.sales_order_items;
DROP POLICY IF EXISTS "Scoped sales order items write" ON public.sales_order_items;
DROP POLICY IF EXISTS "Scoped reservations read" ON public.stock_reservations;
DROP POLICY IF EXISTS "Scoped deliveries read" ON public.delivery_orders;
DROP POLICY IF EXISTS "Scoped deliveries write" ON public.delivery_orders;
DROP POLICY IF EXISTS "Scoped delivery items read" ON public.delivery_order_items;
DROP POLICY IF EXISTS "Scoped delivery items write" ON public.delivery_order_items;
DROP POLICY IF EXISTS "Scoped delivery proofs read" ON public.delivery_proofs;
DROP POLICY IF EXISTS "Scoped delivery proofs write" ON public.delivery_proofs;

CREATE POLICY "Sales read balances" ON public.inventory_balances
  FOR SELECT TO authenticated
  USING (public.has_permission('SALES', 'READ') OR public.has_permission('DELIVERY', 'READ') OR public.has_permission('INVENTORY', 'READ'));

CREATE POLICY "Sales read stock movements" ON public.stock_movements
  FOR SELECT TO authenticated
  USING (public.has_permission('SALES', 'READ') OR public.has_permission('DELIVERY', 'READ') OR public.has_permission('INVENTORY', 'READ'));

CREATE POLICY "Sales read stock movement items" ON public.stock_movement_items
  FOR SELECT TO authenticated
  USING (public.has_permission('SALES', 'READ') OR public.has_permission('DELIVERY', 'READ') OR public.has_permission('INVENTORY', 'READ'));

CREATE POLICY "Scoped sales orders read" ON public.sales_orders
  FOR SELECT TO authenticated
  USING ((public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ')) AND public.can_access_customer(customer_id));

CREATE POLICY "Scoped sales orders write" ON public.sales_orders
  FOR ALL TO authenticated
  USING (public.has_permission('SALES', 'WRITE') AND public.can_access_customer(customer_id))
  WITH CHECK (public.has_permission('SALES', 'WRITE') AND public.can_access_customer(customer_id));

CREATE POLICY "Scoped sales order items read" ON public.sales_order_items
  FOR SELECT TO authenticated
  USING (
    (public.has_permission('SALES', 'READ') OR public.has_permission('ACCOUNTING', 'READ'))
    AND EXISTS (SELECT 1 FROM public.sales_orders so WHERE so.id = sales_order_id AND public.can_access_customer(so.customer_id))
  );

CREATE POLICY "Scoped sales order items write" ON public.sales_order_items
  FOR ALL TO authenticated
  USING (
    public.has_permission('SALES', 'WRITE')
    AND EXISTS (SELECT 1 FROM public.sales_orders so WHERE so.id = sales_order_id AND public.can_access_customer(so.customer_id))
  )
  WITH CHECK (
    public.has_permission('SALES', 'WRITE')
    AND EXISTS (SELECT 1 FROM public.sales_orders so WHERE so.id = sales_order_id AND public.can_access_customer(so.customer_id))
  );

CREATE POLICY "Scoped reservations read" ON public.stock_reservations
  FOR SELECT TO authenticated
  USING (
    public.has_permission('DELIVERY', 'READ')
    OR public.has_permission('INVENTORY', 'READ')
    OR (
      public.has_permission('SALES', 'READ')
      AND EXISTS (SELECT 1 FROM public.sales_orders so WHERE so.id = sales_order_id AND public.can_access_customer(so.customer_id))
    )
  );

CREATE POLICY "Scoped deliveries read" ON public.delivery_orders
  FOR SELECT TO authenticated
  USING (
    public.has_permission('DELIVERY', 'READ')
    OR public.has_permission('INVENTORY', 'READ')
    OR (
      public.has_permission('SALES', 'READ')
      AND EXISTS (SELECT 1 FROM public.sales_orders so WHERE so.id = sales_order_id AND public.can_access_customer(so.customer_id))
    )
  );

CREATE POLICY "Scoped deliveries write" ON public.delivery_orders
  FOR ALL TO authenticated
  USING (
    public.has_permission('DELIVERY', 'WRITE')
    OR public.has_permission('INVENTORY', 'WRITE')
    OR (
      public.has_permission('SALES', 'WRITE')
      AND EXISTS (SELECT 1 FROM public.sales_orders so WHERE so.id = sales_order_id AND public.can_access_customer(so.customer_id))
    )
  )
  WITH CHECK (
    public.has_permission('DELIVERY', 'WRITE')
    OR public.has_permission('INVENTORY', 'WRITE')
    OR (
      public.has_permission('SALES', 'WRITE')
      AND EXISTS (SELECT 1 FROM public.sales_orders so WHERE so.id = sales_order_id AND public.can_access_customer(so.customer_id))
    )
  );

CREATE POLICY "Scoped delivery items read" ON public.delivery_order_items
  FOR SELECT TO authenticated
  USING (
    public.has_permission('DELIVERY', 'READ')
    OR public.has_permission('INVENTORY', 'READ')
    OR (
      public.has_permission('SALES', 'READ')
      AND EXISTS (
        SELECT 1
        FROM public.delivery_orders d
        JOIN public.sales_orders so ON so.id = d.sales_order_id
        WHERE d.id = delivery_order_id AND public.can_access_customer(so.customer_id)
      )
    )
  );

CREATE POLICY "Scoped delivery items write" ON public.delivery_order_items
  FOR ALL TO authenticated
  USING (
    public.has_permission('DELIVERY', 'WRITE')
    OR public.has_permission('INVENTORY', 'WRITE')
    OR (
      public.has_permission('SALES', 'WRITE')
      AND EXISTS (
        SELECT 1
        FROM public.delivery_orders d
        JOIN public.sales_orders so ON so.id = d.sales_order_id
        WHERE d.id = delivery_order_id AND public.can_access_customer(so.customer_id)
      )
    )
  )
  WITH CHECK (
    public.has_permission('DELIVERY', 'WRITE')
    OR public.has_permission('INVENTORY', 'WRITE')
    OR (
      public.has_permission('SALES', 'WRITE')
      AND EXISTS (
        SELECT 1
        FROM public.delivery_orders d
        JOIN public.sales_orders so ON so.id = d.sales_order_id
        WHERE d.id = delivery_order_id AND public.can_access_customer(so.customer_id)
      )
    )
  );

CREATE POLICY "Scoped delivery proofs read" ON public.delivery_proofs
  FOR SELECT TO authenticated
  USING (
    public.has_permission('DELIVERY', 'READ')
    OR public.has_permission('INVENTORY', 'READ')
    OR (
      public.has_permission('SALES', 'READ')
      AND EXISTS (
        SELECT 1
        FROM public.delivery_orders d
        JOIN public.sales_orders so ON so.id = d.sales_order_id
        WHERE d.id = delivery_order_id AND public.can_access_customer(so.customer_id)
      )
    )
  );

CREATE POLICY "Scoped delivery proofs write" ON public.delivery_proofs
  FOR ALL TO authenticated
  USING (
    public.has_permission('DELIVERY', 'WRITE')
    OR public.has_permission('INVENTORY', 'WRITE')
    OR (
      public.has_permission('SALES', 'WRITE')
      AND EXISTS (
        SELECT 1
        FROM public.delivery_orders d
        JOIN public.sales_orders so ON so.id = d.sales_order_id
        WHERE d.id = delivery_order_id AND public.can_access_customer(so.customer_id)
      )
    )
  )
  WITH CHECK (
    public.has_permission('DELIVERY', 'WRITE')
    OR public.has_permission('INVENTORY', 'WRITE')
    OR (
      public.has_permission('SALES', 'WRITE')
      AND EXISTS (
        SELECT 1
        FROM public.delivery_orders d
        JOIN public.sales_orders so ON so.id = d.sales_order_id
        WHERE d.id = delivery_order_id AND public.can_access_customer(so.customer_id)
      )
    )
  );

GRANT EXECUTE ON FUNCTION public.sync_product_stock_quantity(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_sales_write_permission() TO authenticated;
GRANT EXECUTE ON FUNCTION public.assert_delivery_write_permission() TO authenticated;
GRANT EXECUTE ON FUNCTION public.available_stock(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_sales_order(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_delivery_from_sales_order(UUID, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_delivery_order(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_sales_invoice_from_delivery(UUID) TO authenticated;
GRANT SELECT ON public.sales_stock_availability TO authenticated;
