-- Finalize RBAC defaults for procurement so warehouse users can receive goods
-- without seeing purchase prices, invoices or supplier payable balances.

INSERT INTO public.permissions (module_name, action, description) VALUES
  ('RECEIVING', 'READ', 'Xem đơn mua đã duyệt và phiếu nhập kho'),
  ('RECEIVING', 'WRITE', 'Lập và ghi sổ phiếu nhập kho')
ON CONFLICT (module_name, action) DO UPDATE SET description = EXCLUDED.description;

UPDATE public.roles SET description = CASE name
  WHEN 'Admin' THEN 'Quản trị viên toàn quyền'
  WHEN 'Sales' THEN 'Nhân viên kinh doanh'
  WHEN 'KeToan' THEN 'Kế toán'
  WHEN 'ThuKho' THEN 'Thủ kho'
  ELSE description
END
WHERE name IN ('Admin', 'Sales', 'KeToan', 'ThuKho');

UPDATE public.permissions SET description = CASE module_name || ':' || action
  WHEN 'DASHBOARD:READ' THEN 'Xem tổng quan'
  WHEN 'SALES:READ' THEN 'Xem bán hàng'
  WHEN 'SALES:WRITE' THEN 'Tạo và cập nhật bán hàng'
  WHEN 'ORDERS:READ' THEN 'Xem đơn hàng'
  WHEN 'ORDERS:WRITE' THEN 'Tạo và cập nhật đơn hàng'
  WHEN 'INVENTORY:READ' THEN 'Xem kho bãi, vật tư'
  WHEN 'INVENTORY:WRITE' THEN 'Quản lý nhập, xuất và chuyển kho'
  WHEN 'DISPATCH:READ' THEN 'Xem điều phối xe'
  WHEN 'DISPATCH:WRITE' THEN 'Quản lý điều phối xe'
  WHEN 'ACCOUNTING:READ' THEN 'Xem công nợ, thu chi'
  WHEN 'ACCOUNTING:WRITE' THEN 'Thêm và cập nhật công nợ, thu chi'
  WHEN 'CUSTOMERS:READ' THEN 'Xem danh sách khách hàng, đối tác'
  WHEN 'CUSTOMERS:WRITE' THEN 'Thêm và cập nhật khách hàng, đối tác'
  WHEN 'SYSTEM:READ' THEN 'Xem thiết lập hệ thống, phân quyền'
  WHEN 'SYSTEM:WRITE' THEN 'Quản lý thiết lập, tài khoản và phân quyền'
  WHEN 'PROCUREMENT:READ' THEN 'Xem mua hàng, hóa đơn và công nợ nhà cung cấp'
  WHEN 'PROCUREMENT:WRITE' THEN 'Lập PO, hóa đơn mua hàng và ghi công nợ'
  ELSE description
END;

DELETE FROM public.role_permissions rp
USING public.roles r, public.permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.name = 'ThuKho'
  AND p.module_name = 'PROCUREMENT';

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.name IN ('Admin', 'ThuKho')
  AND p.module_name = 'RECEIVING'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.name IN ('Admin', 'KeToan')
  AND p.module_name = 'PROCUREMENT'
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.assert_procurement_write_permission()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_permission('PROCUREMENT', 'WRITE') THEN
    RAISE EXCEPTION 'Bạn không có quyền thực hiện nghiệp vụ mua hàng';
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.assert_receiving_write_permission()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT (public.has_permission('RECEIVING', 'WRITE') OR public.has_permission('PROCUREMENT', 'WRITE')) THEN
    RAISE EXCEPTION 'Bạn không có quyền ghi nhận nhập kho';
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.post_goods_receipt(p_grn_id UUID)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE grn public.goods_receipt_notes%ROWTYPE;
DECLARE invalid_products TEXT;
DECLARE is_fully_received BOOLEAN;
BEGIN
  PERFORM public.assert_receiving_write_permission();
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

DROP POLICY IF EXISTS "Procurement read" ON public.suppliers;
DROP POLICY IF EXISTS "Procurement read" ON public.purchase_orders;
DROP POLICY IF EXISTS "Procurement read" ON public.purchase_order_items;
DROP POLICY IF EXISTS "Procurement read" ON public.goods_receipt_notes;
DROP POLICY IF EXISTS "Procurement read" ON public.goods_receipt_items;
DROP POLICY IF EXISTS "Procurement write" ON public.goods_receipt_notes;
DROP POLICY IF EXISTS "Procurement write" ON public.goods_receipt_items;
DROP POLICY IF EXISTS "Procurement stock read" ON public.inventory_stocks;

CREATE POLICY "Procurement or receiving read" ON public.suppliers
  FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ') OR public.has_permission('RECEIVING', 'READ'));
CREATE POLICY "Procurement or receiving read" ON public.purchase_orders
  FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ') OR public.has_permission('RECEIVING', 'READ'));
CREATE POLICY "Procurement or receiving read" ON public.purchase_order_items
  FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ') OR public.has_permission('RECEIVING', 'READ'));
CREATE POLICY "Procurement or receiving read" ON public.goods_receipt_notes
  FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ') OR public.has_permission('RECEIVING', 'READ'));
CREATE POLICY "Procurement or receiving read" ON public.goods_receipt_items
  FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ') OR public.has_permission('RECEIVING', 'READ'));
CREATE POLICY "Receiving write" ON public.goods_receipt_notes
  FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE') OR public.has_permission('RECEIVING', 'WRITE'))
  WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE') OR public.has_permission('RECEIVING', 'WRITE'));
CREATE POLICY "Receiving write" ON public.goods_receipt_items
  FOR ALL TO authenticated USING (public.has_permission('PROCUREMENT', 'WRITE') OR public.has_permission('RECEIVING', 'WRITE'))
  WITH CHECK (public.has_permission('PROCUREMENT', 'WRITE') OR public.has_permission('RECEIVING', 'WRITE'));
CREATE POLICY "Procurement or receiving stock read" ON public.inventory_stocks
  FOR SELECT TO authenticated USING (public.has_permission('PROCUREMENT', 'READ') OR public.has_permission('RECEIVING', 'READ'));

GRANT EXECUTE ON FUNCTION public.assert_receiving_write_permission() TO authenticated;
