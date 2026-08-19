-- VAT invoice control, tax reconciliation and review alerts.
-- This module tracks VAT evidence separately from physical stock and AP/AR posting.

INSERT INTO public.permissions (module_name, action, description) VALUES
  ('VAT', 'READ', 'Xem hóa đơn VAT, đối soát thuế và cảnh báo tuân thủ'),
  ('VAT', 'WRITE', 'Nhập hóa đơn VAT, xác minh và khớp chứng từ'),
  ('VAT', 'APPROVE', 'Chốt soát xét kỳ thuế và xử lý cảnh báo VAT')
ON CONFLICT (module_name, action) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE p.module_name = 'VAT' AND r.name IN ('Admin', 'KeToan')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.supplier_tax_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL UNIQUE REFERENCES public.suppliers(id) ON DELETE CASCADE,
  tax_code TEXT,
  risk_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (risk_status IN ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'BLOCKED')),
  last_checked_at TIMESTAMPTZ,
  source TEXT,
  note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT,
  customer_type TEXT NOT NULL DEFAULT 'CONG_TRINH' CHECK (customer_type IN ('CONG_TRINH', 'VANG_LAI')),
  address TEXT,
  debt_limit NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (debt_limit >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vat_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_type TEXT NOT NULL CHECK (invoice_type IN ('INPUT', 'OUTPUT')),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  purchase_invoice_id UUID REFERENCES public.purchase_invoices(id) ON DELETE SET NULL,
  invoice_no TEXT NOT NULL,
  symbol TEXT NOT NULL,
  issue_date DATE NOT NULL,
  seller_tax_code TEXT,
  buyer_tax_code TEXT,
  total_before_tax NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (total_before_tax >= 0),
  vat_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0),
  total_amount NUMERIC(18,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  verification_status TEXT NOT NULL DEFAULT 'NEW' CHECK (verification_status IN ('NEW', 'VERIFIED', 'PARTIAL_MATCH', 'NOT_FOUND', 'NEEDS_REVIEW')),
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'VERIFIED', 'MATCHED', 'PARTIALLY_MATCHED', 'NEEDS_REVIEW', 'REJECTED', 'DECLARED')),
  xml_file_url TEXT,
  xml_hash TEXT,
  note TEXT,
  created_by UUID DEFAULT auth.uid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (total_amount = total_before_tax + vat_amount)
);

CREATE TABLE IF NOT EXISTS public.vat_invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vat_invoice_id UUID NOT NULL REFERENCES public.vat_invoices(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  raw_description TEXT NOT NULL,
  quantity NUMERIC(18,3) NOT NULL CHECK (quantity > 0),
  uom_id TEXT,
  unit_price NUMERIC(18,2) NOT NULL CHECK (unit_price >= 0),
  vat_rate NUMERIC(5,2) NOT NULL DEFAULT 10 CHECK (vat_rate >= 0),
  amount NUMERIC(18,2) NOT NULL CHECK (amount >= 0)
);

CREATE TABLE IF NOT EXISTS public.vat_invoice_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vat_invoice_id UUID NOT NULL REFERENCES public.vat_invoices(id) ON DELETE CASCADE,
  verification_source TEXT NOT NULL DEFAULT 'MANUAL',
  invoice_found BOOLEAN NOT NULL DEFAULT false,
  tax_code_matched BOOLEAN NOT NULL DEFAULT false,
  amount_matched BOOLEAN NOT NULL DEFAULT false,
  seller_tax_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (seller_tax_status IN ('UNKNOWN', 'ACTIVE', 'INACTIVE', 'RISKY')),
  seller_risk_status TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK (seller_risk_status IN ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'BLOCKED')),
  result TEXT NOT NULL CHECK (result IN ('PASS', 'WARNING', 'FAIL')),
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  checked_by UUID DEFAULT auth.uid(),
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  note TEXT
);

CREATE TABLE IF NOT EXISTS public.vat_document_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vat_invoice_id UUID NOT NULL REFERENCES public.vat_invoices(id) ON DELETE CASCADE,
  vat_invoice_item_id UUID REFERENCES public.vat_invoice_items(id) ON DELETE CASCADE,
  purchase_order_item_id UUID REFERENCES public.purchase_order_items(id) ON DELETE SET NULL,
  goods_receipt_item_id UUID REFERENCES public.goods_receipt_items(id) ON DELETE SET NULL,
  purchase_invoice_id UUID REFERENCES public.purchase_invoices(id) ON DELETE SET NULL,
  payment_id UUID,
  matched_quantity NUMERIC(18,3) CHECK (matched_quantity IS NULL OR matched_quantity >= 0),
  matched_amount NUMERIC(18,2) CHECK (matched_amount IS NULL OR matched_amount >= 0),
  quantity_delta NUMERIC(18,3) NOT NULL DEFAULT 0,
  amount_delta NUMERIC(18,2) NOT NULL DEFAULT 0,
  match_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (match_status IN ('PENDING', 'MATCHED', 'PARTIAL', 'MISMATCH', 'REJECTED')),
  matched_by UUID DEFAULT auth.uid(),
  matched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  note TEXT
);

CREATE TABLE IF NOT EXISTS public.vat_product_coverage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  tax_period DATE NOT NULL,
  verified_input_quantity NUMERIC(18,3) NOT NULL DEFAULT 0,
  output_quantity NUMERIC(18,3) NOT NULL DEFAULT 0,
  available_quantity NUMERIC(18,3) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'OK' CHECK (status IN ('OK', 'NEGATIVE', 'REVIEW')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, tax_period)
);

CREATE TABLE IF NOT EXISTS public.tax_compliance_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  description TEXT,
  severity TEXT NOT NULL DEFAULT 'WARNING' CHECK (severity IN ('INFO', 'WARNING', 'HIGH', 'CRITICAL')),
  threshold_amount NUMERIC(18,2),
  threshold_days INTEGER,
  is_active BOOLEAN NOT NULL DEFAULT true,
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (code, version)
);

CREATE TABLE IF NOT EXISTS public.tax_compliance_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_type TEXT NOT NULL CHECK (alert_type IN (
    'INVOICE_NOT_VERIFIED',
    'INVOICE_NOT_FOUND',
    'DUPLICATE_INVOICE',
    'SUPPLIER_HIGH_RISK',
    'GOODS_WITHOUT_INPUT_INVOICE',
    'INVOICE_WITHOUT_GOODS_RECEIPT',
    'VAT_COVERAGE_NEGATIVE',
    'QTY_OR_VALUE_MISMATCH',
    'PAYMENT_EVIDENCE_MISSING',
    'TAX_PERIOD_UNRESOLVED_ITEMS'
  )),
  severity TEXT NOT NULL DEFAULT 'WARNING' CHECK (severity IN ('INFO', 'WARNING', 'HIGH', 'CRITICAL')),
  entity_type TEXT NOT NULL,
  entity_id UUID,
  tax_period DATE,
  message TEXT NOT NULL,
  recommendation TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED')),
  dedupe_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID,
  resolution_note TEXT,
  UNIQUE (dedupe_key)
);

CREATE INDEX IF NOT EXISTS vat_invoices_issue_date_idx ON public.vat_invoices(issue_date DESC);
CREATE INDEX IF NOT EXISTS vat_invoices_status_idx ON public.vat_invoices(status, verification_status);
CREATE INDEX IF NOT EXISTS vat_invoice_items_invoice_id_idx ON public.vat_invoice_items(vat_invoice_id);
CREATE INDEX IF NOT EXISTS vat_document_matches_invoice_id_idx ON public.vat_document_matches(vat_invoice_id);
CREATE INDEX IF NOT EXISTS vat_document_matches_grn_item_id_idx ON public.vat_document_matches(goods_receipt_item_id);
CREATE INDEX IF NOT EXISTS tax_compliance_alerts_status_idx ON public.tax_compliance_alerts(status, severity);

CREATE UNIQUE INDEX IF NOT EXISTS vat_invoices_identity_idx
  ON public.vat_invoices (seller_tax_code, symbol, invoice_no)
  WHERE seller_tax_code IS NOT NULL AND seller_tax_code <> '';

CREATE UNIQUE INDEX IF NOT EXISTS vat_invoices_xml_hash_idx
  ON public.vat_invoices (xml_hash)
  WHERE xml_hash IS NOT NULL AND xml_hash <> '';

CREATE OR REPLACE FUNCTION public.set_vat_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS supplier_tax_profiles_set_updated_at ON public.supplier_tax_profiles;
CREATE TRIGGER supplier_tax_profiles_set_updated_at
  BEFORE UPDATE ON public.supplier_tax_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_vat_updated_at();

DROP TRIGGER IF EXISTS vat_invoices_set_updated_at ON public.vat_invoices;
CREATE TRIGGER vat_invoices_set_updated_at
  BEFORE UPDATE ON public.vat_invoices
  FOR EACH ROW EXECUTE FUNCTION public.set_vat_updated_at();

CREATE OR REPLACE FUNCTION public.assert_vat_write_permission()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_permission('VAT', 'WRITE') THEN
    RAISE EXCEPTION 'Bạn không có quyền ghi dữ liệu kiểm soát VAT';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.calculate_vat_invoice_risk(p_vat_invoice_id UUID)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inv public.vat_invoices%ROWTYPE;
  score INTEGER := 0;
  duplicate_count INTEGER := 0;
  unmatched_items INTEGER := 0;
  mismatch_items INTEGER := 0;
  supplier_risk TEXT;
BEGIN
  SELECT * INTO inv FROM public.vat_invoices WHERE id = p_vat_invoice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy hóa đơn VAT';
  END IF;

  IF inv.verification_status IN ('NEW', 'NOT_FOUND', 'NEEDS_REVIEW') THEN
    score := score + 25;
  END IF;

  SELECT COUNT(*) INTO duplicate_count
  FROM public.vat_invoices vi
  WHERE vi.id <> inv.id
    AND vi.seller_tax_code = inv.seller_tax_code
    AND vi.symbol = inv.symbol
    AND vi.invoice_no = inv.invoice_no;
  IF duplicate_count > 0 THEN
    score := score + 35;
  END IF;

  IF inv.xml_hash IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.vat_invoices vi WHERE vi.id <> inv.id AND vi.xml_hash = inv.xml_hash
  ) THEN
    score := score + 35;
  END IF;

  SELECT stp.risk_status INTO supplier_risk
  FROM public.supplier_tax_profiles stp
  WHERE stp.supplier_id = inv.supplier_id;
  IF supplier_risk IN ('HIGH', 'BLOCKED') THEN
    score := score + 25;
  ELSIF supplier_risk = 'MEDIUM' THEN
    score := score + 10;
  END IF;

  SELECT COUNT(*) INTO unmatched_items
  FROM public.vat_invoice_items vii
  LEFT JOIN public.vat_document_matches vdm
    ON vdm.vat_invoice_item_id = vii.id AND vdm.match_status IN ('MATCHED', 'PARTIAL')
  WHERE vii.vat_invoice_id = inv.id AND vdm.id IS NULL;
  IF inv.invoice_type = 'INPUT' AND unmatched_items > 0 THEN
    score := score + LEAST(30, unmatched_items * 10);
  END IF;

  SELECT COUNT(*) INTO mismatch_items
  FROM public.vat_document_matches
  WHERE vat_invoice_id = inv.id
    AND (match_status = 'MISMATCH' OR abs(quantity_delta) > 0.001 OR abs(amount_delta) > 1);
  IF mismatch_items > 0 THEN
    score := score + LEAST(30, mismatch_items * 15);
  END IF;

  score := LEAST(score, 100);

  UPDATE public.vat_invoices
  SET risk_score = score,
      status = CASE
        WHEN status IN ('REJECTED', 'DECLARED') THEN status
        WHEN score >= 60 THEN 'NEEDS_REVIEW'
        WHEN verification_status = 'VERIFIED'
          AND EXISTS (SELECT 1 FROM public.vat_document_matches WHERE vat_invoice_id = inv.id AND match_status = 'MATCHED')
          THEN 'MATCHED'
        WHEN verification_status = 'VERIFIED' THEN 'VERIFIED'
        ELSE status
      END
  WHERE id = inv.id;

  RETURN score;
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_vat_product_coverage(p_period DATE DEFAULT date_trunc('month', current_date)::date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  period_start DATE := date_trunc('month', p_period)::date;
  period_end DATE := (date_trunc('month', p_period) + interval '1 month')::date;
BEGIN
  PERFORM public.assert_vat_write_permission();

  INSERT INTO public.vat_product_coverage (
    product_id,
    tax_period,
    verified_input_quantity,
    output_quantity,
    available_quantity,
    status,
    updated_at
  )
  SELECT
    p.id,
    period_start,
    COALESCE(input_totals.quantity, 0),
    COALESCE(output_totals.quantity, 0),
    COALESCE(input_totals.quantity, 0) - COALESCE(output_totals.quantity, 0),
    CASE
      WHEN COALESCE(input_totals.quantity, 0) - COALESCE(output_totals.quantity, 0) < 0 THEN 'NEGATIVE'
      ELSE 'OK'
    END,
    now()
  FROM public.products p
  LEFT JOIN LATERAL (
    SELECT SUM(vii.quantity) AS quantity
    FROM public.vat_invoice_items vii
    JOIN public.vat_invoices vi ON vi.id = vii.vat_invoice_id
    WHERE vii.product_id = p.id
      AND vi.invoice_type = 'INPUT'
      AND vi.verification_status = 'VERIFIED'
      AND vi.status IN ('VERIFIED', 'MATCHED', 'PARTIALLY_MATCHED', 'DECLARED')
      AND vi.issue_date >= period_start AND vi.issue_date < period_end
  ) input_totals ON true
  LEFT JOIN LATERAL (
    SELECT SUM(vii.quantity) AS quantity
    FROM public.vat_invoice_items vii
    JOIN public.vat_invoices vi ON vi.id = vii.vat_invoice_id
    WHERE vii.product_id = p.id
      AND vi.invoice_type = 'OUTPUT'
      AND vi.status <> 'REJECTED'
      AND vi.issue_date >= period_start AND vi.issue_date < period_end
  ) output_totals ON true
  WHERE COALESCE(input_totals.quantity, 0) <> 0 OR COALESCE(output_totals.quantity, 0) <> 0
  ON CONFLICT (product_id, tax_period)
  DO UPDATE SET
    verified_input_quantity = EXCLUDED.verified_input_quantity,
    output_quantity = EXCLUDED.output_quantity,
    available_quantity = EXCLUDED.available_quantity,
    status = EXCLUDED.status,
    updated_at = now();

  INSERT INTO public.tax_compliance_alerts (
    alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key
  )
  SELECT
    'VAT_COVERAGE_NEGATIVE',
    'HIGH',
    'VAT_PRODUCT_COVERAGE',
    vpc.id,
    period_start,
    'Sản phẩm có lượng xuất VAT lớn hơn hóa đơn VAT đầu vào đã xác minh trong kỳ.',
    'Kiểm tra chứng từ đầu vào, kỳ kê khai và mapping sản phẩm trước khi chốt kỳ.',
    'VAT_COVERAGE_NEGATIVE:' || vpc.product_id || ':' || period_start::text
  FROM public.vat_product_coverage vpc
  WHERE vpc.tax_period = period_start AND vpc.status = 'NEGATIVE'
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_vat_compliance_alerts()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  unmatched_days INTEGER := 3;
  payment_threshold NUMERIC(18,2) := 20000000;
BEGIN
  PERFORM public.assert_vat_write_permission();

  SELECT COALESCE(MAX(threshold_days), unmatched_days) INTO unmatched_days
  FROM public.tax_compliance_rules
  WHERE code = 'GOODS_WITHOUT_INPUT_INVOICE' AND is_active = true
    AND effective_from <= current_date AND (effective_to IS NULL OR effective_to >= current_date);

  SELECT COALESCE(MAX(threshold_amount), payment_threshold) INTO payment_threshold
  FROM public.tax_compliance_rules
  WHERE code = 'PAYMENT_EVIDENCE_MISSING' AND is_active = true
    AND effective_from <= current_date AND (effective_to IS NULL OR effective_to >= current_date);

  INSERT INTO public.tax_compliance_alerts (alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key)
  SELECT
    'INVOICE_NOT_VERIFIED',
    CASE WHEN vi.issue_date < current_date - interval '7 days' THEN 'HIGH' ELSE 'WARNING' END,
    'VAT_INVOICE',
    vi.id,
    date_trunc('month', vi.issue_date)::date,
    'Hóa đơn VAT chưa có kết quả xác minh.',
    'Đối chiếu thông tin hóa đơn với nguồn xác minh hợp lệ và cập nhật kết quả.',
    'INVOICE_NOT_VERIFIED:' || vi.id::text
  FROM public.vat_invoices vi
  WHERE vi.status <> 'REJECTED' AND vi.verification_status IN ('NEW', 'NEEDS_REVIEW')
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO public.tax_compliance_alerts (alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key)
  SELECT
    'INVOICE_NOT_FOUND',
    'CRITICAL',
    'VAT_INVOICE',
    vi.id,
    date_trunc('month', vi.issue_date)::date,
    'Hóa đơn VAT đang được đánh dấu không tìm thấy khi xác minh.',
    'Tạm dừng ghi nhận thuế đầu vào/đầu ra liên quan cho tới khi có bằng chứng rõ ràng.',
    'INVOICE_NOT_FOUND:' || vi.id::text
  FROM public.vat_invoices vi
  WHERE vi.status <> 'REJECTED' AND vi.verification_status = 'NOT_FOUND'
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO public.tax_compliance_alerts (alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key)
  SELECT
    'SUPPLIER_HIGH_RISK',
    CASE WHEN stp.risk_status = 'BLOCKED' THEN 'CRITICAL' ELSE 'HIGH' END,
    'SUPPLIER',
    stp.supplier_id,
    null,
    'Nhà cung cấp có trạng thái thuế cần soát xét trước khi hạch toán VAT.',
    'Yêu cầu kế toán kiểm tra hồ sơ nhà cung cấp và chứng từ liên quan.',
    'SUPPLIER_HIGH_RISK:' || stp.supplier_id::text
  FROM public.supplier_tax_profiles stp
  WHERE stp.risk_status IN ('HIGH', 'BLOCKED')
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO public.tax_compliance_alerts (alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key)
  SELECT
    'GOODS_WITHOUT_INPUT_INVOICE',
    'HIGH',
    'GOODS_RECEIPT_ITEM',
    gri.id,
    date_trunc('month', grn.received_date)::date,
    'Hàng đã nhập kho nhưng chưa được khớp với hóa đơn VAT đầu vào.',
    'Theo dõi nhà cung cấp gửi hóa đơn và chỉ ghi nhận VAT đầu vào khi chứng từ hợp lệ.',
    'GOODS_WITHOUT_INPUT_INVOICE:' || gri.id::text
  FROM public.goods_receipt_notes grn
  JOIN public.goods_receipt_items gri ON gri.grn_id = grn.id
  LEFT JOIN public.vat_document_matches vdm
    ON vdm.goods_receipt_item_id = gri.id AND vdm.match_status IN ('MATCHED', 'PARTIAL')
  WHERE grn.status = 'POSTED'
    AND grn.received_date <= current_date - unmatched_days
    AND vdm.id IS NULL
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO public.tax_compliance_alerts (alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key)
  SELECT
    'INVOICE_WITHOUT_GOODS_RECEIPT',
    'HIGH',
    'VAT_INVOICE_ITEM',
    vii.id,
    date_trunc('month', vi.issue_date)::date,
    'Hóa đơn VAT đầu vào chưa có dòng nhập kho tương ứng.',
    'Khớp với GRN/PO hoặc chuyển trạng thái soát xét nếu đây là chi phí không nhập kho.',
    'INVOICE_WITHOUT_GOODS_RECEIPT:' || vii.id::text
  FROM public.vat_invoices vi
  JOIN public.vat_invoice_items vii ON vii.vat_invoice_id = vi.id
  LEFT JOIN public.vat_document_matches vdm
    ON vdm.vat_invoice_item_id = vii.id AND vdm.goods_receipt_item_id IS NOT NULL AND vdm.match_status IN ('MATCHED', 'PARTIAL')
  WHERE vi.invoice_type = 'INPUT'
    AND vi.status <> 'REJECTED'
    AND vdm.id IS NULL
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO public.tax_compliance_alerts (alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key)
  SELECT
    'QTY_OR_VALUE_MISMATCH',
    'HIGH',
    'VAT_DOCUMENT_MATCH',
    vdm.id,
    date_trunc('month', vi.issue_date)::date,
    'Dòng khớp VAT có chênh lệch số lượng hoặc giá trị.',
    'Kiểm tra lại PO, GRN, hóa đơn và chỉ chuyển matched khi nguyên nhân đã rõ.',
    'QTY_OR_VALUE_MISMATCH:' || vdm.id::text
  FROM public.vat_document_matches vdm
  JOIN public.vat_invoices vi ON vi.id = vdm.vat_invoice_id
  WHERE vdm.match_status = 'MISMATCH' OR abs(vdm.quantity_delta) > 0.001 OR abs(vdm.amount_delta) > 1
  ON CONFLICT (dedupe_key) DO NOTHING;

  INSERT INTO public.tax_compliance_alerts (alert_type, severity, entity_type, entity_id, tax_period, message, recommendation, dedupe_key)
  SELECT
    'PAYMENT_EVIDENCE_MISSING',
    'WARNING',
    'VAT_INVOICE',
    vi.id,
    date_trunc('month', vi.issue_date)::date,
    'Hóa đơn giá trị lớn chưa có bằng chứng thanh toán được gắn vào hồ sơ đối soát.',
    'Bổ sung tham chiếu thanh toán hoặc ghi chú lý do chưa thanh toán.',
    'PAYMENT_EVIDENCE_MISSING:' || vi.id::text
  FROM public.vat_invoices vi
  WHERE vi.invoice_type = 'INPUT'
    AND vi.total_amount >= payment_threshold
    AND vi.status <> 'REJECTED'
    AND NOT EXISTS (
      SELECT 1 FROM public.vat_document_matches vdm
      WHERE vdm.vat_invoice_id = vi.id AND vdm.payment_id IS NOT NULL
    )
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;

INSERT INTO public.tax_compliance_rules (code, version, name, description, severity, threshold_days, threshold_amount) VALUES
  ('GOODS_WITHOUT_INPUT_INVOICE', 1, 'Hàng nhập chưa có hóa đơn VAT đầu vào', 'Số ngày tối đa sau khi nhập kho mà chưa khớp hóa đơn VAT.', 'HIGH', 3, null),
  ('PAYMENT_EVIDENCE_MISSING', 1, 'Thiếu bằng chứng thanh toán', 'Ngưỡng giá trị hóa đơn cần gắn bằng chứng thanh toán để ưu tiên soát xét.', 'WARNING', null, 20000000)
ON CONFLICT (code, version) DO NOTHING;

ALTER TABLE public.supplier_tax_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vat_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vat_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vat_invoice_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vat_document_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vat_product_coverage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_compliance_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tax_compliance_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "VAT read products" ON public.products FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write products" ON public.products FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));
CREATE POLICY "VAT read suppliers" ON public.suppliers FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT read supplier profiles" ON public.supplier_tax_profiles FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write supplier profiles" ON public.supplier_tax_profiles FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));
CREATE POLICY "VAT read invoices" ON public.vat_invoices FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write invoices" ON public.vat_invoices FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));
CREATE POLICY "VAT read invoice items" ON public.vat_invoice_items FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write invoice items" ON public.vat_invoice_items FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));
CREATE POLICY "VAT read verifications" ON public.vat_invoice_verifications FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write verifications" ON public.vat_invoice_verifications FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));
CREATE POLICY "VAT read matches" ON public.vat_document_matches FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write matches" ON public.vat_document_matches FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));
CREATE POLICY "VAT read coverage" ON public.vat_product_coverage FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write coverage" ON public.vat_product_coverage FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));
CREATE POLICY "VAT read rules" ON public.tax_compliance_rules FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write rules" ON public.tax_compliance_rules FOR ALL TO authenticated USING (public.has_permission('VAT', 'APPROVE')) WITH CHECK (public.has_permission('VAT', 'APPROVE'));
CREATE POLICY "VAT read alerts" ON public.tax_compliance_alerts FOR SELECT TO authenticated USING (public.has_permission('VAT', 'READ'));
CREATE POLICY "VAT write alerts" ON public.tax_compliance_alerts FOR ALL TO authenticated USING (public.has_permission('VAT', 'WRITE')) WITH CHECK (public.has_permission('VAT', 'WRITE'));

GRANT EXECUTE ON FUNCTION public.calculate_vat_invoice_risk(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_vat_product_coverage(DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_vat_compliance_alerts() TO authenticated;
