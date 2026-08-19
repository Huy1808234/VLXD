-- Harden the procurement workflow: authorization, immutable posted documents,
-- cumulative matching, stock posting and payable settlement.

CREATE TABLE IF NOT EXISTS public.inventory_stocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id UUID NOT NULL REFERENCES public.warehouses(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  batch_no TEXT NOT NULL DEFAULT 'UNBATCHED',
  expiry_date DATE NOT NULL DEFAULT DATE '9999-12-31',
  quantity_on_hand NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (warehouse_id, product_id, batch_no, expiry_date)
);

CREATE TABLE IF NOT EXISTS public.procurement_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  action TEXT NOT NULL,
  actor_id UUID DEFAULT auth.uid(),
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.assert_procurement_write_permission()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_permission('PROCUREMENT', 'WRITE') THEN
    RAISE EXCEPTION 'Bạn không có quyền thực hiện nghiệp vụ mua hàng';
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.prevent_illegal_procurement_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'purchase_orders' THEN
    IF OLD.status <> 'DRAFT' AND (NEW.supplier_id, NEW.code, NEW.total_amount) IS DISTINCT FROM (OLD.supplier_id, OLD.code, OLD.total_amount) THEN
      RAISE EXCEPTION 'Không thể thay đổi nội dung PO đã duyệt';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND current_setting('app.procurement_workflow', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'Trạng thái PO chỉ được thay đổi qua nghiệp vụ hệ thống';
    END IF;
  ELSIF TG_TABLE_NAME = 'goods_receipt_notes' THEN
    IF OLD.status <> 'DRAFT' AND (NEW.po_id, NEW.warehouse_id, NEW.received_date) IS DISTINCT FROM (OLD.po_id, OLD.warehouse_id, OLD.received_date) THEN
      RAISE EXCEPTION 'Không thể thay đổi phiếu nhập kho đã ghi sổ';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND current_setting('app.procurement_workflow', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'Trạng thái phiếu nhập chỉ được thay đổi qua nghiệp vụ hệ thống';
    END IF;
  ELSIF TG_TABLE_NAME = 'purchase_invoices' THEN
    IF OLD.status = 'POSTED' AND (NEW.invoice_no, NEW.po_id, NEW.grn_id, NEW.supplier_id, NEW.total_amount, NEW.invoice_date) IS DISTINCT FROM (OLD.invoice_no, OLD.po_id, OLD.grn_id, OLD.supplier_id, OLD.total_amount, OLD.invoice_date) THEN
      RAISE EXCEPTION 'Không thể thay đổi hóa đơn đã ghi sổ';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND current_setting('app.procurement_workflow', true) IS DISTINCT FROM 'on' THEN
      RAISE EXCEPTION 'Trạng thái hóa đơn chỉ được thay đổi qua nghiệp vụ hệ thống';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.prevent_locked_procurement_item_change()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE document_status TEXT;
DECLARE document_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'purchase_order_items' THEN
    document_id := COALESCE(NEW.po_id, OLD.po_id);
    SELECT status INTO document_status FROM public.purchase_orders WHERE id = document_id;
  ELSIF TG_TABLE_NAME = 'goods_receipt_items' THEN
    document_id := COALESCE(NEW.grn_id, OLD.grn_id);
    SELECT status INTO document_status FROM public.goods_receipt_notes WHERE id = document_id;
  ELSE
    document_id := COALESCE(NEW.purchase_invoice_id, OLD.purchase_invoice_id);
    SELECT status INTO document_status FROM public.purchase_invoices WHERE id = document_id;
  END IF;
  IF document_status <> 'DRAFT' THEN RAISE EXCEPTION 'Không thể thay đổi chi tiết của chứng từ không còn ở trạng thái nháp'; END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END; $$;

CREATE OR REPLACE FUNCTION public.prevent_direct_supplier_balance_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.debt_balance IS DISTINCT FROM OLD.debt_balance AND current_setting('app.procurement_workflow', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Số dư công nợ chỉ được thay đổi qua nghiệp vụ ghi sổ hoặc thanh toán';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.approve_purchase_order(p_po_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_procurement_write_permission();
  PERFORM 1 FROM public.purchase_orders WHERE id = p_po_id AND status = 'DRAFT' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PO không tồn tại hoặc không còn ở trạng thái nháp'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchase_order_items WHERE po_id = p_po_id) THEN RAISE EXCEPTION 'PO phải có ít nhất một mặt hàng'; END IF;
  PERFORM set_config('app.procurement_workflow', 'on', true);
  UPDATE public.purchase_orders SET status = 'APPROVED' WHERE id = p_po_id;
  INSERT INTO public.procurement_audit_logs(entity_type, entity_id, action) VALUES ('PURCHASE_ORDER', p_po_id, 'APPROVED');
END; $$;

CREATE OR REPLACE FUNCTION public.post_goods_receipt(p_grn_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE grn public.goods_receipt_notes%ROWTYPE;
DECLARE invalid_products TEXT;
DECLARE is_fully_received BOOLEAN;
BEGIN
  PERFORM public.assert_procurement_write_permission();
  SELECT * INTO grn FROM public.goods_receipt_notes WHERE id = p_grn_id AND status = 'DRAFT' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Phiếu nhập không tồn tại hoặc không còn ở trạng thái nháp'; END IF;
  PERFORM 1 FROM public.purchase_orders WHERE id = grn.po_id AND status IN ('APPROVED', 'PARTIALLY_RECEIVED') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PO chưa được duyệt hoặc không thể nhận hàng'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.goods_receipt_items WHERE grn_id = grn.id) THEN RAISE EXCEPTION 'Phiếu nhập phải có ít nhất một mặt hàng'; END IF;
  SELECT string_agg(product_name, ', ') INTO invalid_products FROM (
    SELECT p.name AS product_name
    FROM public.goods_receipt_items gri
    JOIN public.products p ON p.id = gri.product_id
    LEFT JOIN public.purchase_order_items poi ON poi.po_id = grn.po_id AND poi.product_id = gri.product_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(other_gri.received_quantity), 0) AS posted_quantity
      FROM public.goods_receipt_notes other_grn
      JOIN public.goods_receipt_items other_gri ON other_gri.grn_id = other_grn.id
      WHERE other_grn.po_id = grn.po_id AND other_grn.status = 'POSTED' AND other_gri.product_id = gri.product_id
    ) received ON true
    WHERE gri.grn_id = grn.id
      AND (poi.id IS NULL OR received.posted_quantity + gri.received_quantity > poi.ordered_quantity)
  ) invalid_lines;
  IF invalid_products IS NOT NULL THEN RAISE EXCEPTION 'Số lượng nhận vượt PO hoặc mặt hàng không thuộc PO: %', invalid_products; END IF;
  INSERT INTO public.inventory_stocks (warehouse_id, product_id, batch_no, expiry_date, quantity_on_hand)
  SELECT grn.warehouse_id, product_id, COALESCE(batch_no, 'UNBATCHED'), COALESCE(expiry_date, DATE '9999-12-31'), received_quantity
  FROM public.goods_receipt_items WHERE grn_id = grn.id
  ON CONFLICT (warehouse_id, product_id, batch_no, expiry_date)
  DO UPDATE SET quantity_on_hand = public.inventory_stocks.quantity_on_hand + EXCLUDED.quantity_on_hand, updated_at = now();
  SELECT bool_and(received_quantity >= ordered_quantity) INTO is_fully_received
  FROM public.purchase_order_items poi
  LEFT JOIN LATERAL (
    SELECT COALESCE(SUM(gri.received_quantity), 0) AS received_quantity
    FROM public.goods_receipt_notes posted_grn JOIN public.goods_receipt_items gri ON gri.grn_id = posted_grn.id
    WHERE posted_grn.po_id = grn.po_id AND (posted_grn.status = 'POSTED' OR posted_grn.id = grn.id) AND gri.product_id = poi.product_id
  ) totals ON true;
  PERFORM set_config('app.procurement_workflow', 'on', true);
  UPDATE public.goods_receipt_notes SET status = 'POSTED' WHERE id = grn.id;
  UPDATE public.purchase_orders SET status = CASE WHEN is_fully_received THEN 'RECEIVED' ELSE 'PARTIALLY_RECEIVED' END WHERE id = grn.po_id;
  INSERT INTO public.procurement_audit_logs(entity_type, entity_id, action) VALUES ('GOODS_RECEIPT', grn.id, 'POSTED');
END; $$;

CREATE OR REPLACE FUNCTION public.post_purchase_invoice(p_invoice_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE inv public.purchase_invoices%ROWTYPE;
DECLARE computed_total NUMERIC(18,2);
DECLARE mismatch TEXT;
BEGIN
  PERFORM public.assert_procurement_write_permission();
  SELECT * INTO inv FROM public.purchase_invoices WHERE id = p_invoice_id AND status IN ('DRAFT', 'MATCHED') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Hóa đơn không tồn tại hoặc không thể ghi sổ'; END IF;
  PERFORM 1 FROM public.goods_receipt_notes WHERE id = inv.grn_id AND po_id = inv.po_id AND status = 'POSTED' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Phiếu nhập chưa ghi sổ hoặc không thuộc PO'; END IF;
  PERFORM 1 FROM public.purchase_orders WHERE id = inv.po_id AND supplier_id = inv.supplier_id AND status <> 'CANCELLED' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nhà cung cấp không khớp với PO'; END IF;
  SELECT COALESCE(SUM(invoiced_quantity * unit_price), 0) INTO computed_total FROM public.purchase_invoice_items WHERE purchase_invoice_id = inv.id;
  IF computed_total = 0 OR abs(computed_total - inv.total_amount) > 0.01 THEN RAISE EXCEPTION 'Tổng hóa đơn không khớp chi tiết hóa đơn'; END IF;
  SELECT string_agg(product_name, ', ') INTO mismatch FROM (
    SELECT p.name AS product_name
    FROM public.purchase_invoice_items ii
    JOIN public.products p ON p.id = ii.product_id
    LEFT JOIN public.purchase_order_items poi ON poi.po_id = inv.po_id AND poi.product_id = ii.product_id
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(gri.received_quantity), 0) AS received_quantity
      FROM public.goods_receipt_items gri WHERE gri.grn_id = inv.grn_id AND gri.product_id = ii.product_id
    ) receipt ON true
    LEFT JOIN LATERAL (
      SELECT COALESCE(SUM(other_ii.invoiced_quantity), 0) AS already_invoiced
      FROM public.purchase_invoices other_inv
      JOIN public.purchase_invoice_items other_ii ON other_ii.purchase_invoice_id = other_inv.id
      WHERE other_inv.grn_id = inv.grn_id AND other_inv.status = 'POSTED' AND other_ii.product_id = ii.product_id
    ) prior_invoice ON true
    WHERE ii.purchase_invoice_id = inv.id
      AND (poi.id IS NULL OR ii.unit_price <> poi.unit_price OR prior_invoice.already_invoiced + ii.invoiced_quantity > receipt.received_quantity)
  ) mismatched_lines;
  IF mismatch IS NOT NULL THEN RAISE EXCEPTION '3-Way Matching không đạt: %', mismatch; END IF;
  PERFORM set_config('app.procurement_workflow', 'on', true);
  UPDATE public.purchase_invoices SET status = 'POSTED', posted_at = now() WHERE id = inv.id;
  INSERT INTO public.supplier_ledger_entries (supplier_id, purchase_invoice_id, entry_type, credit_amount, entry_date, note)
  VALUES (inv.supplier_id, inv.id, 'INVOICE', inv.total_amount, inv.invoice_date, 'Ghi nhận công nợ từ hóa đơn ' || inv.invoice_no);
  UPDATE public.suppliers SET debt_balance = debt_balance + inv.total_amount WHERE id = inv.supplier_id;
  INSERT INTO public.procurement_audit_logs(entity_type, entity_id, action) VALUES ('PURCHASE_INVOICE', inv.id, 'POSTED');
END; $$;

CREATE OR REPLACE FUNCTION public.record_supplier_payment(p_supplier_id UUID, p_amount NUMERIC, p_payment_date DATE DEFAULT CURRENT_DATE, p_note TEXT DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_permission('PROCUREMENT', 'WRITE') OR public.has_permission('ACCOUNTING', 'WRITE')) THEN RAISE EXCEPTION 'Bạn không có quyền ghi nhận thanh toán'; END IF;
  IF p_amount <= 0 THEN RAISE EXCEPTION 'Số tiền thanh toán phải lớn hơn 0'; END IF;
  PERFORM 1 FROM public.suppliers WHERE id = p_supplier_id AND debt_balance >= p_amount FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Số tiền thanh toán vượt công nợ hiện tại hoặc nhà cung cấp không tồn tại'; END IF;
  PERFORM set_config('app.procurement_workflow', 'on', true);
  INSERT INTO public.supplier_ledger_entries(supplier_id, entry_type, debit_amount, entry_date, note) VALUES (p_supplier_id, 'PAYMENT', p_amount, p_payment_date, p_note);
  UPDATE public.suppliers SET debt_balance = debt_balance - p_amount WHERE id = p_supplier_id;
  INSERT INTO public.procurement_audit_logs(entity_type, entity_id, action, detail) VALUES ('SUPPLIER', p_supplier_id, 'PAYMENT_RECORDED', jsonb_build_object('amount', p_amount));
END; $$;

CREATE TRIGGER purchase_orders_workflow_guard BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.prevent_illegal_procurement_change();
CREATE TRIGGER goods_receipt_notes_workflow_guard BEFORE UPDATE ON public.goods_receipt_notes FOR EACH ROW EXECUTE FUNCTION public.prevent_illegal_procurement_change();
CREATE TRIGGER purchase_invoices_workflow_guard BEFORE UPDATE ON public.purchase_invoices FOR EACH ROW EXECUTE FUNCTION public.prevent_illegal_procurement_change();
CREATE TRIGGER suppliers_balance_guard BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.prevent_direct_supplier_balance_change();
CREATE TRIGGER purchase_order_items_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_order_items FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_procurement_item_change();
CREATE TRIGGER goods_receipt_items_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON public.goods_receipt_items FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_procurement_item_change();
CREATE TRIGGER purchase_invoice_items_lock_guard BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_invoice_items FOR EACH ROW EXECUTE FUNCTION public.prevent_locked_procurement_item_change();

ALTER TABLE public.inventory_stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procurement_audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Procurement stock read" ON public.inventory_stocks FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));
CREATE POLICY "Procurement audit read" ON public.procurement_audit_logs FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ'));

GRANT EXECUTE ON FUNCTION public.approve_purchase_order(UUID), public.post_goods_receipt(UUID), public.post_purchase_invoice(UUID), public.record_supplier_payment(UUID, NUMERIC, DATE, TEXT) TO authenticated;
