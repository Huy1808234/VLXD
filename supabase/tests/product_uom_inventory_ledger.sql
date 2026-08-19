BEGIN;

DO $$
DECLARE
  v_test_user_id UUID := gen_random_uuid();
  v_admin_role_id UUID;
  v_customer_id UUID := gen_random_uuid();
  v_supplier_id UUID := gen_random_uuid();
  v_warehouse_id UUID := gen_random_uuid();
  v_product_id UUID := gen_random_uuid();
  v_batch_product_id UUID := gen_random_uuid();
  v_po_id UUID := gen_random_uuid();
  v_grn_id UUID := gen_random_uuid();
  v_batch_po_id UUID := gen_random_uuid();
  v_batch_grn_id UUID := gen_random_uuid();
  v_so_id UUID := gen_random_uuid();
  v_delivery_id UUID;
  v_bag_uom UUID;
  v_kg_uom UUID;
  v_qty NUMERIC(18,3);
  v_reserved NUMERIC(18,3);
  v_count INTEGER;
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
    'product-uom-inventory-test@example.invalid',
    'test',
    now(),
    now(),
    now()
  );

  INSERT INTO public.user_profiles (id, full_name, role_id, is_active)
  VALUES (v_test_user_id, 'Product UOM Inventory Test', v_admin_role_id, true);

  PERFORM set_config('request.jwt.claim.sub', v_test_user_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT id INTO v_bag_uom FROM public.uoms WHERE code = 'BAG';
  SELECT id INTO v_kg_uom FROM public.uoms WHERE code = 'KG';

  INSERT INTO public.warehouses (id, name)
  VALUES (v_warehouse_id, 'Product UOM Inventory Test Warehouse');

  INSERT INTO public.suppliers (id, name)
  VALUES (v_supplier_id, 'Product UOM Inventory Test Supplier');

  INSERT INTO public.products (id, name, unit, base_uom_id, purchase_uom_id, sales_uom_id, retail_price, wholesale_price)
  VALUES (v_product_id, 'Product UOM Inventory Test Cement', 'kg', v_kg_uom, v_bag_uom, v_kg_uom, 2000, 50000);

  INSERT INTO public.uom_conversions (product_id, from_uom_id, to_uom_id, conversion_rate)
  VALUES (v_product_id, v_bag_uom, v_kg_uom, 50);

  INSERT INTO public.purchase_orders (id, code, supplier_id, status)
  VALUES (v_po_id, 'PO-UOM-INV-TEST', v_supplier_id, 'APPROVED');

  INSERT INTO public.purchase_order_items (po_id, product_id, ordered_quantity, uom_id, unit_price)
  VALUES (v_po_id, v_product_id, 2, v_bag_uom, 50000);

  INSERT INTO public.goods_receipt_notes (id, code, po_id, warehouse_id, received_date)
  VALUES (v_grn_id, 'GRN-UOM-INV-TEST', v_po_id, v_warehouse_id, DATE '2026-08-19');

  INSERT INTO public.goods_receipt_items (grn_id, product_id, batch_no, received_quantity, uom_id)
  VALUES (v_grn_id, v_product_id, 'BATCH-UOM-1', 2, v_bag_uom);

  PERFORM public.post_goods_receipt(v_grn_id);
  PERFORM public.post_goods_receipt(v_grn_id);

  SELECT count(*) INTO v_count
  FROM public.stock_movements
  WHERE movement_type = 'PURCHASE_RECEIPT'
    AND reference_type = 'GOODS_RECEIPT'
    AND reference_id = v_grn_id
    AND status = 'POSTED';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Goods receipt retry created % stock movements', v_count;
  END IF;

  SELECT count(*) INTO v_count
  FROM public.stock_movement_items
  WHERE source_type = 'GOODS_RECEIPT'
    AND source_id = v_grn_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Goods receipt created % stock movement items', v_count;
  END IF;

  SELECT quantity_on_hand, reserved_qty INTO v_qty, v_reserved
  FROM public.inventory_balances
  WHERE warehouse_id = v_warehouse_id
    AND product_id = v_product_id
    AND batch_no = 'BATCH-UOM-1';
  IF v_qty <> 100 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'Receipt did not post converted base quantity. on_hand=%, reserved=%', v_qty, v_reserved;
  END IF;

  SELECT stock_quantity INTO v_qty FROM public.products WHERE id = v_product_id;
  IF v_qty <> 100 THEN
    RAISE EXCEPTION 'Product stock projection expected 100, got %', v_qty;
  END IF;

  SELECT quantity_on_hand INTO v_qty
  FROM public.inventory_stocks
  WHERE warehouse_id = v_warehouse_id
    AND product_id = v_product_id
    AND batch_no = 'BATCH-UOM-1';
  IF v_qty <> 100 THEN
    RAISE EXCEPTION 'Legacy inventory_stocks projection expected 100, got %', v_qty;
  END IF;

  PERFORM set_config('app.inventory_workflow', '', true);
  PERFORM set_config('app.procurement_workflow', '', true);
  PERFORM set_config('app.sales_workflow', '', true);

  BEGIN
    UPDATE public.products SET stock_quantity = 101 WHERE id = v_product_id;
    RAISE EXCEPTION 'Direct products.stock_quantity update was not blocked';
  EXCEPTION WHEN OTHERS THEN
    IF position('projection' IN SQLERRM) = 0 THEN
      RAISE;
    END IF;
  END;

  BEGIN
    INSERT INTO public.inventory_balances (warehouse_id, product_id, batch_no, expiry_date, quantity_on_hand)
    VALUES (v_warehouse_id, v_product_id, 'DIRECT-GUARD', DATE '9999-12-31', 1);
    RAISE EXCEPTION 'Direct inventory_balances insert was not blocked';
  EXCEPTION WHEN OTHERS THEN
    IF position('stock workflow functions' IN SQLERRM) = 0 THEN
      RAISE;
    END IF;
  END;

  PERFORM set_config('app.inventory_workflow', 'on', true);

  INSERT INTO public.products (id, name, unit, base_uom_id, purchase_uom_id, sales_uom_id, track_batch)
  VALUES (v_batch_product_id, 'Product UOM Batch Test', 'kg', v_kg_uom, v_kg_uom, v_kg_uom, true);

  INSERT INTO public.purchase_orders (id, code, supplier_id, status)
  VALUES (v_batch_po_id, 'PO-BATCH-INV-TEST', v_supplier_id, 'APPROVED');

  INSERT INTO public.purchase_order_items (po_id, product_id, ordered_quantity, uom_id, unit_price)
  VALUES (v_batch_po_id, v_batch_product_id, 1, v_kg_uom, 1000);

  INSERT INTO public.goods_receipt_notes (id, code, po_id, warehouse_id, received_date)
  VALUES (v_batch_grn_id, 'GRN-BATCH-INV-TEST', v_batch_po_id, v_warehouse_id, DATE '2026-08-19');

  INSERT INTO public.goods_receipt_items (grn_id, product_id, received_quantity, uom_id)
  VALUES (v_batch_grn_id, v_batch_product_id, 1, v_kg_uom);

  BEGIN
    PERFORM public.post_goods_receipt(v_batch_grn_id);
    RAISE EXCEPTION 'Batch-tracked product receipt without batch was not blocked';
  EXCEPTION WHEN OTHERS THEN
    IF position('Batch number is required' IN SQLERRM) = 0 THEN
      RAISE;
    END IF;
  END;

  SELECT count(*) INTO v_count
  FROM public.stock_movements
  WHERE reference_type = 'GOODS_RECEIPT'
    AND reference_id = v_batch_grn_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Failed batch receipt left stock movement behind';
  END IF;

  INSERT INTO public.customers (id, code, full_name, customer_type, credit_limit, payment_term_days, status)
  VALUES (v_customer_id, 'CUS-UOM-INV', 'Product UOM Inventory Customer', 'CONG_TRINH', 0, 0, 'ACTIVE');

  INSERT INTO public.sales_orders (id, code, customer_id, order_date)
  VALUES (v_so_id, 'SO-UOM-INV-TEST', v_customer_id, DATE '2026-08-19');

  INSERT INTO public.sales_order_items (sales_order_id, product_id, quantity, uom_id, unit_price, vat_rate, line_amount)
  VALUES (v_so_id, v_product_id, 10, v_kg_uom::text, 2000, 10, 20000);

  PERFORM public.confirm_sales_order(v_so_id, v_warehouse_id);

  SELECT reserved_qty INTO v_reserved
  FROM public.inventory_balances
  WHERE warehouse_id = v_warehouse_id
    AND product_id = v_product_id
    AND batch_no = 'BATCH-UOM-1';
  IF v_reserved <> 10 THEN
    RAISE EXCEPTION 'Sales confirmation reserved %, expected 10', v_reserved;
  END IF;

  v_delivery_id := public.create_delivery_from_sales_order(v_so_id, DATE '2026-08-19', 'Receiver');
  PERFORM public.post_delivery_order(v_delivery_id);
  PERFORM public.post_delivery_order(v_delivery_id);

  SELECT count(*) INTO v_count
  FROM public.stock_movements
  WHERE movement_type = 'SALES_DELIVERY'
    AND reference_type = 'DELIVERY_ORDER'
    AND reference_id = v_delivery_id
    AND status = 'POSTED';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Delivery retry created % stock movements', v_count;
  END IF;

  SELECT quantity_on_hand, reserved_qty INTO v_qty, v_reserved
  FROM public.inventory_balances
  WHERE warehouse_id = v_warehouse_id
    AND product_id = v_product_id
    AND batch_no = 'BATCH-UOM-1';
  IF v_qty <> 90 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'Delivery did not issue stock correctly. on_hand=%, reserved=%', v_qty, v_reserved;
  END IF;
END $$;

ROLLBACK;
