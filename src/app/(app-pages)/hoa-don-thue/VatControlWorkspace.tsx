"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  message as antdMessage,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Tooltip,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  AuditOutlined,
  BarcodeOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  FileSearchOutlined,
  LinkOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { createCatalogProduct } from "@/data/catalog/actions";
import {
  createTaxRule,
  createVatDocumentMatch,
  createVatInvoice,
  generateVatAlerts,
  refreshVatCoverage,
  resolveTaxAlert,
  upsertSupplierTaxProfile,
  verifyVatInvoice,
} from "@/data/vat/actions";
import type {
  getVatControlOverview,
  GoodsReceiptItemForVat,
  PurchaseOrderItemForVat,
  TaxAlertRow,
  TaxRuleRow,
  VatCoverageRow,
  VatDocumentMatchRow,
  VatInvoiceRow,
  VatSupplier,
} from "@/data/vat/actions";
import styles from "./VatControlWorkspace.module.css";

type VatOverview = Exclude<Awaited<ReturnType<typeof getVatControlOverview>>, { error: string }>;

type Props = {
  data?: VatOverview;
  error?: { title: string; description: string; missingMigration?: boolean };
  capabilities: { canWrite: boolean; canApprove: boolean };
};

const moneyFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const numberFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });

function formatMoney(value: number | null | undefined) {
  return moneyFormatter.format(Number(value ?? 0));
}

function severityColor(severity: string) {
  if (severity === "CRITICAL") return "red";
  if (severity === "HIGH") return "volcano";
  if (severity === "WARNING") return "gold";
  return "blue";
}

function statusColor(status: string) {
  if (["MATCHED", "VERIFIED", "RESOLVED", "OK", "DECLARED", "PASS"].includes(status)) return "green";
  if (["NEEDS_REVIEW", "PARTIALLY_MATCHED", "PARTIAL", "WARNING", "OPEN"].includes(status)) return "gold";
  if (["REJECTED", "NOT_FOUND", "MISMATCH", "NEGATIVE", "FAIL", "CRITICAL"].includes(status)) return "red";
  return "default";
}

function latestVerification(invoice: VatInvoiceRow) {
  return [...invoice.vat_invoice_verifications].sort((a, b) => b.checked_at.localeCompare(a.checked_at))[0] ?? null;
}

function subscribeToClientMount(onStoreChange: () => void) {
  const timeoutId = window.setTimeout(onStoreChange, 0);
  return () => window.clearTimeout(timeoutId);
}

function getClientMountedSnapshot() {
  return true;
}

function getServerMountedSnapshot() {
  return false;
}

export function VatControlWorkspace({ data, error, capabilities }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const mounted = useSyncExternalStore(subscribeToClientMount, getClientMountedSnapshot, getServerMountedSnapshot);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<VatInvoiceRow | null>(null);
  const [matchTarget, setMatchTarget] = useState<VatInvoiceRow | null>(null);
  const [supplierTarget, setSupplierTarget] = useState<VatSupplier | null>(null);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [invoiceForm] = Form.useForm();
  const [productForm] = Form.useForm();
  const [verifyForm] = Form.useForm();
  const [matchForm] = Form.useForm();
  const [supplierForm] = Form.useForm();
  const [ruleForm] = Form.useForm();

  const metrics = useMemo(() => {
    const invoices = data?.invoices ?? [];
    const alerts = data?.alerts ?? [];
    const inputVat = invoices
      .filter((invoice) => invoice.invoice_type === "INPUT" && invoice.verification_status === "VERIFIED")
      .reduce((total, invoice) => total + invoice.vat_amount, 0);
    const outputVat = invoices
      .filter((invoice) => invoice.invoice_type === "OUTPUT" && invoice.status !== "REJECTED")
      .reduce((total, invoice) => total + invoice.vat_amount, 0);
    const highRisk = invoices.filter((invoice) => invoice.risk_score >= 60 || invoice.status === "NEEDS_REVIEW").length;
    const openAlerts = alerts.filter((alert) => alert.status === "OPEN" || alert.status === "IN_REVIEW").length;
    const negativeCoverage = (data?.coverage ?? []).filter((row) => row.status === "NEGATIVE").length;
    return { inputVat, outputVat, payableVat: outputVat - inputVat, highRisk, openAlerts, negativeCoverage };
  }, [data]);

  const productOptions = (data?.products ?? []).map((product) => ({
    value: product.id,
    label: `${product.name} (${product.unit})`,
  }));
  const supplierOptions = (data?.suppliers ?? []).map((supplier) => ({
    value: supplier.id,
    label: supplier.tax_code ? `${supplier.name} - MST ${supplier.tax_code}` : supplier.name,
  }));
  const customerOptions = (data?.customers ?? []).map((customer) => ({
    value: customer.id,
    label: customer.phone ? `${customer.full_name} - ${customer.phone}` : customer.full_name,
  }));

  const runAction = (action: () => Promise<{ success: true } | { success: false; error: string }>, successText: string) => {
    startTransition(async () => {
      const result = await action();
      if (result.success) {
        antdMessage.open({ type: "success", content: successText });
        router.refresh();
      } else {
        antdMessage.open({ type: "error", content: result.error });
      }
    });
  };

  const submitInvoice = async () => {
    const values = await invoiceForm.validateFields();
    runAction(async () => createVatInvoice(values), "Đã ghi nhận hóa đơn VAT.");
    setInvoiceOpen(false);
    invoiceForm.resetFields();
  };

  const submitVerification = async () => {
    if (!verifyTarget) return;
    const values = await verifyForm.validateFields();
    runAction(async () => verifyVatInvoice({ ...values, vatInvoiceId: verifyTarget.id }), "Đã cập nhật kết quả xác minh.");
    setVerifyTarget(null);
    verifyForm.resetFields();
  };

  const submitMatch = async () => {
    if (!matchTarget) return;
    const values = await matchForm.validateFields();
    runAction(async () => createVatDocumentMatch({ ...values, vatInvoiceId: matchTarget.id }), "Đã tạo dòng khớp chứng từ.");
    setMatchTarget(null);
    matchForm.resetFields();
  };

  const submitSupplierProfile = async () => {
    if (!supplierTarget) return;
    const values = await supplierForm.validateFields();
    runAction(async () => upsertSupplierTaxProfile({ ...values, supplierId: supplierTarget.id }), "Đã cập nhật hồ sơ thuế nhà cung cấp.");
    setSupplierTarget(null);
    supplierForm.resetFields();
  };

  const submitRule = async () => {
    const values = await ruleForm.validateFields();
    runAction(async () => createTaxRule(values), "Đã thêm rule kiểm soát thuế.");
    setRuleOpen(false);
    ruleForm.resetFields();
  };

  const invoiceColumns: ColumnsType<VatInvoiceRow> = [
    {
      title: "Hóa đơn",
      dataIndex: "invoice_no",
      render: (_, invoice) => (
        <Space orientation="vertical" size={0}>
          <strong>{invoice.symbol} / {invoice.invoice_no}</strong>
          <span className={styles.muted}>{invoice.issue_date}</span>
        </Space>
      ),
    },
    {
      title: "Loại",
      dataIndex: "invoice_type",
      render: (value: string) => <Tag color={value === "INPUT" ? "cyan" : "purple"}>{value}</Tag>,
      width: 92,
    },
    {
      title: "Đối tượng",
      render: (_, invoice) => invoice.suppliers?.name ?? invoice.customers?.full_name ?? "Chưa gắn",
    },
    {
      title: "VAT",
      dataIndex: "vat_amount",
      align: "right",
      render: (value: number) => formatMoney(value),
    },
    {
      title: "Tổng tiền",
      dataIndex: "total_amount",
      align: "right",
      render: (value: number) => formatMoney(value),
    },
    {
      title: "Xác minh",
      dataIndex: "verification_status",
      render: (value: string, invoice) => {
        const verification = latestVerification(invoice);
        return (
          <Space orientation="vertical" size={0}>
            <Tag color={statusColor(value)}>{value}</Tag>
            {verification ? <span className={styles.muted}>{verification.verification_source}</span> : null}
          </Space>
        );
      },
    },
    {
      title: "Rủi ro",
      dataIndex: "risk_score",
      align: "right",
      render: (value: number) => <Tag color={value >= 60 ? "red" : value >= 30 ? "gold" : "green"}>{value}</Tag>,
      width: 90,
    },
    {
      title: "",
      key: "actions",
      align: "right",
      width: 156,
      render: (_, invoice) => (
        <Space size={4}>
          <Tooltip title="Xác minh hóa đơn">
            <Button
              icon={<FileSearchOutlined />}
              size="small"
              disabled={!capabilities.canWrite}
              onClick={() => {
                setVerifyTarget(invoice);
                verifyForm.setFieldsValue({
                  verificationSource: "MANUAL",
                  invoiceFound: true,
                  taxCodeMatched: true,
                  amountMatched: true,
                  sellerTaxStatus: "ACTIVE",
                  sellerRiskStatus: "LOW",
                  result: "PASS",
                });
              }}
            />
          </Tooltip>
          <Tooltip title="Khớp PO/GRN">
            <Button
              icon={<LinkOutlined />}
              size="small"
              disabled={!capabilities.canWrite}
              onClick={() => {
                setMatchTarget(invoice);
                matchForm.setFieldsValue({ matchStatus: "MATCHED" });
              }}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  const alertColumns: ColumnsType<TaxAlertRow> = [
    { title: "Loại cảnh báo", dataIndex: "alert_type", render: (value: string) => <Tag color="geekblue">{value}</Tag> },
    { title: "Mức", dataIndex: "severity", width: 100, render: (value: string) => <Tag color={severityColor(value)}>{value}</Tag> },
    { title: "Nội dung", dataIndex: "message" },
    { title: "Kỳ", dataIndex: "tax_period", width: 112, render: (value: string | null) => value ?? "-" },
    { title: "Trạng thái", dataIndex: "status", width: 112, render: (value: string) => <Tag color={statusColor(value)}>{value}</Tag> },
    {
      title: "",
      width: 72,
      align: "right",
      render: (_, alert) => (
        <Tooltip title="Đánh dấu đã xử lý">
          <Button
            icon={<CheckCircleOutlined />}
            size="small"
            disabled={!capabilities.canWrite || alert.status === "RESOLVED"}
            onClick={() => runAction(async () => resolveTaxAlert(alert.id, "Đã soát xét thủ công."), "Đã xử lý cảnh báo.")}
          />
        </Tooltip>
      ),
    },
  ];

  const coverageColumns: ColumnsType<VatCoverageRow> = [
    { title: "Sản phẩm", render: (_, row) => row.products?.name ?? row.product_id },
    { title: "Kỳ thuế", dataIndex: "tax_period", width: 120 },
    { title: "Đầu vào đã xác minh", dataIndex: "verified_input_quantity", align: "right", render: (value: number) => numberFormatter.format(value) },
    { title: "Đầu ra", dataIndex: "output_quantity", align: "right", render: (value: number) => numberFormatter.format(value) },
    { title: "Còn khả dụng", dataIndex: "available_quantity", align: "right", render: (value: number) => numberFormatter.format(value) },
    { title: "Trạng thái", dataIndex: "status", width: 116, render: (value: string) => <Tag color={statusColor(value)}>{value}</Tag> },
  ];

  const supplierColumns: ColumnsType<VatSupplier> = [
    { title: "Nhà cung cấp", dataIndex: "name" },
    { title: "Mã số thuế", dataIndex: "tax_code", width: 180 },
    { title: "Công nợ", dataIndex: "debt_balance", align: "right", render: (value: number) => formatMoney(value) },
    {
      title: "",
      width: 80,
      align: "right",
      render: (_, supplier) => (
        <Tooltip title="Cập nhật hồ sơ rủi ro thuế">
          <Button
            icon={<SafetyCertificateOutlined />}
            size="small"
            disabled={!capabilities.canWrite}
            onClick={() => {
              const profile = data?.supplierProfiles.find((item) => item.supplier_id === supplier.id);
              setSupplierTarget(supplier);
              supplierForm.setFieldsValue({
                taxCode: profile?.tax_code ?? supplier.tax_code ?? "",
                riskStatus: profile?.risk_status ?? "UNKNOWN",
                source: profile?.source ?? "",
                note: profile?.note ?? "",
              });
            }}
          />
        </Tooltip>
      ),
    },
  ];

  const ruleColumns: ColumnsType<TaxRuleRow> = [
    { title: "Rule", dataIndex: "code", render: (value: string, row) => <strong>{value} v{row.version}</strong> },
    { title: "Tên", dataIndex: "name" },
    { title: "Mức", dataIndex: "severity", width: 100, render: (value: string) => <Tag color={severityColor(value)}>{value}</Tag> },
    { title: "Ngưỡng tiền", dataIndex: "threshold_amount", align: "right", render: (value: number | null) => value == null ? "-" : formatMoney(value) },
    { title: "Ngưỡng ngày", dataIndex: "threshold_days", align: "right", render: (value: number | null) => value ?? "-" },
    { title: "Hiệu lực", dataIndex: "is_active", width: 90, render: (value: boolean) => <Tag color={value ? "green" : "default"}>{value ? "ACTIVE" : "OFF"}</Tag> },
  ];

  const matchColumns: ColumnsType<VatDocumentMatchRow> = [
    { title: "Invoice item", dataIndex: "vat_invoice_item_id", ellipsis: true },
    { title: "PO item", dataIndex: "purchase_order_item_id", ellipsis: true },
    { title: "GRN item", dataIndex: "goods_receipt_item_id", ellipsis: true },
    { title: "SL khớp", dataIndex: "matched_quantity", align: "right", render: (value: number | null) => value == null ? "-" : numberFormatter.format(value) },
    { title: "Tiền khớp", dataIndex: "matched_amount", align: "right", render: (value: number | null) => value == null ? "-" : formatMoney(value) },
    { title: "Delta", render: (_, row) => `${numberFormatter.format(row.quantity_delta)} / ${formatMoney(row.amount_delta)}` },
    { title: "Trạng thái", dataIndex: "match_status", render: (value: string) => <Tag color={statusColor(value)}>{value}</Tag> },
  ];

  if (error) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          title={error.title}
          description={
            <div>
              <div>{error.description}</div>
              {error.missingMigration ? (
                <div style={{ marginTop: 8 }}>
                  Hãy chạy migration <code>supabase/migrations/20260819000100_vat_invoice_control.sql</code>, sau đó reload schema cache/dev server.
                </div>
              ) : null}
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <div className={styles.eyebrow}>VAT Invoice Control</div>
          <h1 className={styles.title}>Kiểm soát hóa đơn VAT & đối soát thuế</h1>
          <p className={styles.subtitle}>
            Theo dõi hóa đơn đầu vào/đầu ra, xác minh chứng từ, khớp PO - GRN - hóa đơn và ưu tiên cảnh báo trước khi chốt kỳ.
          </p>
        </div>
        <div className={styles.actions}>
          <Button icon={<ReloadOutlined />} disabled={!capabilities.canWrite || isPending} onClick={() => runAction(async () => generateVatAlerts(), "Đã chạy bộ cảnh báo VAT.")}>
            Chạy cảnh báo
          </Button>
          <Button icon={<AuditOutlined />} disabled={!capabilities.canWrite || isPending} onClick={() => runAction(async () => refreshVatCoverage(), "Đã tính lại coverage VAT.")}>
            Tính coverage
          </Button>
          <Button icon={<BarcodeOutlined />} disabled={!capabilities.canWrite} onClick={() => setProductOpen(true)}>
            Vật tư
          </Button>
          <Button type="primary" icon={<PlusOutlined />} disabled={!capabilities.canWrite} onClick={() => setInvoiceOpen(true)}>
            Nhập hóa đơn
          </Button>
        </div>
      </div>

      <div className={styles.metrics}>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>VAT đầu ra</div>
          <div className={styles.metricValue}>{formatMoney(metrics.outputVat)}</div>
          <div className={styles.metricHint}>Hóa đơn bán ra chưa bị loại</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>VAT đầu vào đã xác minh</div>
          <div className={styles.metricValue}>{formatMoney(metrics.inputVat)}</div>
          <div className={styles.metricHint}>Chỉ tính hóa đơn VERIFIED</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>VAT tạm tính</div>
          <div className={styles.metricValue}>{formatMoney(metrics.payableVat)}</div>
          <div className={styles.metricHint}>Đầu ra trừ đầu vào xác minh</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Cảnh báo mở</div>
          <div className={styles.metricValue}>{metrics.openAlerts}</div>
          <div className={styles.metricHint}>{metrics.highRisk} hóa đơn rủi ro cao</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Coverage âm</div>
          <div className={styles.metricValue}>{metrics.negativeCoverage}</div>
          <div className={styles.metricHint}>Sản phẩm cần soát xét kỳ thuế</div>
        </div>
      </div>

      <div className={styles.surface}>
        <Tabs
          defaultActiveKey="queue"
          items={[
            {
              key: "queue",
              label: "Hàng chờ soát xét",
              children: (
                <div className={styles.stack}>
                  <div className={styles.toolbar}>
                    <div>
                      <div className={styles.toolbarTitle}>Cảnh báo ưu tiên</div>
                      <div className={styles.toolbarMeta}>Không kết luận pháp lý tự động, chỉ xếp ưu tiên để kế toán kiểm tra.</div>
                    </div>
                  </div>
                  <Table rowKey="id" columns={alertColumns} dataSource={(data?.alerts ?? []).filter((alert) => alert.status !== "RESOLVED")} pagination={{ pageSize: 8 }} />
                </div>
              ),
            },
            {
              key: "invoices",
              label: "Inbox hóa đơn",
              children: <Table rowKey="id" columns={invoiceColumns} dataSource={data?.invoices ?? []} pagination={{ pageSize: 10 }} expandable={{ expandedRowRender: (invoice) => (
                <Table rowKey="id" columns={[
                  { title: "Hàng hóa/dịch vụ", dataIndex: "raw_description" },
                  { title: "Sản phẩm", render: (_, item) => item.products?.name ?? "-" },
                  { title: "SL", dataIndex: "quantity", align: "right", render: (value: number) => numberFormatter.format(value) },
                  { title: "Đơn giá", dataIndex: "unit_price", align: "right", render: (value: number) => formatMoney(value) },
                  { title: "VAT %", dataIndex: "vat_rate", align: "right" },
                  { title: "Thành tiền", dataIndex: "amount", align: "right", render: (value: number) => formatMoney(value) },
                ]} dataSource={invoice.vat_invoice_items} pagination={false} />
              ) }} />,
            },
            {
              key: "matching",
              label: "Khớp PO/GRN",
              children: <Table rowKey="id" columns={matchColumns} dataSource={(data?.invoices ?? []).flatMap((invoice) => invoice.vat_document_matches)} pagination={{ pageSize: 10 }} />,
            },
            {
              key: "coverage",
              label: "Coverage VAT",
              children: <Table rowKey="id" columns={coverageColumns} dataSource={data?.coverage ?? []} pagination={{ pageSize: 10 }} />,
            },
            {
              key: "suppliers",
              label: "Rủi ro NCC",
              children: <Table rowKey="id" columns={supplierColumns} dataSource={data?.suppliers ?? []} pagination={{ pageSize: 10 }} />,
            },
            {
              key: "rules",
              label: "Rule kỳ thuế",
              children: (
                <div className={styles.stack}>
                  <div className={styles.toolbar}>
                    <div>
                      <div className={styles.toolbarTitle}>Tax compliance rules</div>
                      <div className={styles.toolbarMeta}>Rule có version để thay đổi chính sách mà vẫn giữ lịch sử kỳ cũ.</div>
                    </div>
                    <Button icon={<SettingOutlined />} disabled={!capabilities.canApprove} onClick={() => setRuleOpen(true)}>Thêm rule</Button>
                  </div>
                  <Table rowKey="id" columns={ruleColumns} dataSource={data?.rules ?? []} pagination={{ pageSize: 10 }} />
                </div>
              ),
            },
          ]}
        />
      </div>

      {mounted ? (
        <>
      <Modal title="Thêm vật tư" open={productOpen} onCancel={() => setProductOpen(false)} onOk={async () => {
        const values = await productForm.validateFields();
        runAction(async () => createCatalogProduct(values), "Đã tạo vật tư.");
        setProductOpen(false);
        productForm.resetFields();
      }} confirmLoading={isPending} forceRender destroyOnHidden>
        <Form form={productForm} layout="vertical" initialValues={{ unit: "Bao", retailPrice: 0, wholesalePrice: 0, minStockThreshold: 0 }}>
          <Form.Item name="name" label="Tên vật tư" rules={[{ required: true }]}>
            <Input placeholder="Xi măng PCB40, Cát xây tô, Sơn nội thất..." />
          </Form.Item>
          <div className={styles.matchGrid}>
            <Form.Item name="unit" label="Đơn vị tính" rules={[{ required: true }]}>
              <Select showSearch options={["Bao", "Tấn", "Khối", "Viên", "Thùng", "Lon", "Kg", "Mét"].map((unit) => ({ value: unit, label: unit }))} />
            </Form.Item>
            <Form.Item name="minStockThreshold" label="Tồn cảnh báo">
              <InputNumber min={0} precision={3} style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item name="wholesalePrice" label="Giá mua dự kiến">
              <InputNumber min={0} precision={0} style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item name="retailPrice" label="Giá bán tham khảo">
              <InputNumber min={0} precision={0} style={{ width: "100%" }} />
            </Form.Item>
          </div>
        </Form>
      </Modal>

      <Modal title="Nhập hóa đơn VAT" open={invoiceOpen} onCancel={() => setInvoiceOpen(false)} onOk={submitInvoice} confirmLoading={isPending} width={980} forceRender destroyOnHidden>
        <Form form={invoiceForm} layout="vertical" initialValues={{ invoiceType: "INPUT", issueDate: new Date().toISOString().slice(0, 10), items: [{ vatRate: 10, quantity: 1 }] }}>
          <div className={styles.matchGrid}>
            <Form.Item name="invoiceType" label="Loại hóa đơn" rules={[{ required: true }]}>
              <Select options={[{ value: "INPUT", label: "Đầu vào" }, { value: "OUTPUT", label: "Đầu ra" }]} />
            </Form.Item>
            <Form.Item name="issueDate" label="Ngày hóa đơn" rules={[{ required: true }]}>
              <Input type="date" />
            </Form.Item>
            <Form.Item name="supplierId" label="Nhà cung cấp">
              <Select allowClear showSearch optionFilterProp="label" options={supplierOptions} />
            </Form.Item>
            <Form.Item name="customerId" label="Khách hàng">
              <Select allowClear showSearch optionFilterProp="label" options={customerOptions} />
            </Form.Item>
            <Form.Item name="symbol" label="Ký hiệu" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="invoiceNo" label="Số hóa đơn" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="sellerTaxCode" label="MST bên bán">
              <Input />
            </Form.Item>
            <Form.Item name="buyerTaxCode" label="MST bên mua">
              <Input />
            </Form.Item>
            <Form.Item name="xmlHash" label="XML hash">
              <Input />
            </Form.Item>
            <Form.Item name="xmlFileUrl" label="File XML URL">
              <Input />
            </Form.Item>
          </div>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.List name="items">
            {(fields, { add, remove }) => (
              <div className={styles.stack}>
                {fields.map((field) => {
                  const { key, ...fieldProps } = field;
                  return (
                    <div className={styles.lineGrid} key={key}>
                      <Form.Item {...fieldProps} name={[field.name, "productId"]}>
                        <Select placeholder="Sản phẩm" allowClear showSearch optionFilterProp="label" options={productOptions} />
                      </Form.Item>
                      <Form.Item {...fieldProps} name={[field.name, "rawDescription"]} rules={[{ required: true }]}>
                        <Input placeholder="Mô tả trên hóa đơn" />
                      </Form.Item>
                      <Form.Item {...fieldProps} name={[field.name, "quantity"]} rules={[{ required: true }]}>
                        <InputNumber placeholder="SL" min={0} style={{ width: "100%" }} />
                      </Form.Item>
                      <Form.Item {...fieldProps} name={[field.name, "unitPrice"]} rules={[{ required: true }]}>
                        <InputNumber placeholder="Đơn giá" min={0} style={{ width: "100%" }} />
                      </Form.Item>
                      <Form.Item {...fieldProps} name={[field.name, "vatRate"]} rules={[{ required: true }]}>
                        <InputNumber placeholder="VAT %" min={0} max={20} style={{ width: "100%" }} />
                      </Form.Item>
                      <Tooltip title="Xóa dòng">
                        <Button danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                      </Tooltip>
                    </div>
                  );
                })}
                <Space>
                  <Button icon={<PlusOutlined />} onClick={() => add({ quantity: 1, vatRate: 10 })}>Thêm dòng</Button>
                  <Button icon={<BarcodeOutlined />} onClick={() => setProductOpen(true)}>Tạo vật tư</Button>
                </Space>
              </div>
            )}
          </Form.List>
        </Form>
      </Modal>

      <Modal title="Xác minh hóa đơn VAT" open={Boolean(verifyTarget)} onCancel={() => setVerifyTarget(null)} onOk={submitVerification} confirmLoading={isPending} forceRender destroyOnHidden>
        <Form form={verifyForm} layout="vertical">
          <Form.Item name="verificationSource" label="Nguồn xác minh" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="invoiceFound" valuePropName="checked"><Checkbox>Tìm thấy hóa đơn trên nguồn xác minh</Checkbox></Form.Item>
          <Form.Item name="taxCodeMatched" valuePropName="checked"><Checkbox>MST khớp</Checkbox></Form.Item>
          <Form.Item name="amountMatched" valuePropName="checked"><Checkbox>Số tiền khớp</Checkbox></Form.Item>
          <Form.Item name="sellerTaxStatus" label="Trạng thái MST bên bán" rules={[{ required: true }]}>
            <Select options={["UNKNOWN", "ACTIVE", "INACTIVE", "RISKY"].map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="sellerRiskStatus" label="Rủi ro bên bán" rules={[{ required: true }]}>
            <Select options={["UNKNOWN", "LOW", "MEDIUM", "HIGH", "BLOCKED"].map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="result" label="Kết quả" rules={[{ required: true }]}>
            <Select options={["PASS", "WARNING", "FAIL"].map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú"><Input.TextArea rows={3} /></Form.Item>
        </Form>
      </Modal>

      <Modal title="Khớp hóa đơn với PO/GRN" open={Boolean(matchTarget)} onCancel={() => setMatchTarget(null)} onOk={submitMatch} confirmLoading={isPending} width={860} forceRender destroyOnHidden>
        <Form form={matchForm} layout="vertical">
          <div className={styles.matchGrid}>
            <Form.Item name="vatInvoiceItemId" label="Dòng hóa đơn VAT">
              <Select allowClear showSearch optionFilterProp="label" options={(matchTarget?.vat_invoice_items ?? []).map((item) => ({ value: item.id, label: `${item.raw_description} - ${numberFormatter.format(item.quantity)}` }))} />
            </Form.Item>
            <Form.Item name="purchaseOrderItemId" label="Dòng PO">
              <Select allowClear showSearch optionFilterProp="label" options={(data?.poItems ?? []).map((item: PurchaseOrderItemForVat) => ({ value: item.id, label: `${item.purchase_orders?.code ?? "PO"} - ${item.products?.name ?? item.product_id}` }))} />
            </Form.Item>
            <Form.Item name="goodsReceiptItemId" label="Dòng nhập kho">
              <Select allowClear showSearch optionFilterProp="label" options={(data?.grnItems ?? []).map((item: GoodsReceiptItemForVat) => ({ value: item.id, label: `${item.goods_receipt_notes?.code ?? "GRN"} - ${item.products?.name ?? item.product_id}` }))} />
            </Form.Item>
            <Form.Item name="purchaseInvoiceId" label="Hóa đơn mua hàng/AP">
              <Select allowClear showSearch optionFilterProp="label" options={(data?.purchaseInvoices ?? []).map((invoice) => ({ value: invoice.id, label: `${invoice.invoice_no} - ${formatMoney(Number(invoice.total_amount ?? 0))}` }))} />
            </Form.Item>
            <Form.Item name="matchedQuantity" label="Số lượng khớp"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
            <Form.Item name="matchedAmount" label="Giá trị khớp"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
            <Form.Item name="matchStatus" label="Trạng thái khớp" rules={[{ required: true }]}>
              <Select options={["PENDING", "MATCHED", "PARTIAL", "MISMATCH", "REJECTED"].map((value) => ({ value, label: value }))} />
            </Form.Item>
          </div>
          <Form.Item name="note" label="Ghi chú"><Input.TextArea rows={3} /></Form.Item>
        </Form>
      </Modal>

      <Modal title="Hồ sơ rủi ro thuế nhà cung cấp" open={Boolean(supplierTarget)} onCancel={() => setSupplierTarget(null)} onOk={submitSupplierProfile} confirmLoading={isPending} forceRender destroyOnHidden>
        <Form form={supplierForm} layout="vertical">
          <Form.Item name="taxCode" label="Mã số thuế"><Input /></Form.Item>
          <Form.Item name="riskStatus" label="Trạng thái rủi ro" rules={[{ required: true }]}>
            <Select options={["UNKNOWN", "LOW", "MEDIUM", "HIGH", "BLOCKED"].map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="source" label="Nguồn kiểm tra"><Input /></Form.Item>
          <Form.Item name="note" label="Ghi chú"><Input.TextArea rows={3} /></Form.Item>
        </Form>
      </Modal>

      <Modal title="Thêm rule kiểm soát thuế" open={ruleOpen} onCancel={() => setRuleOpen(false)} onOk={submitRule} confirmLoading={isPending} forceRender destroyOnHidden>
        <Form form={ruleForm} layout="vertical" initialValues={{ version: 1, severity: "WARNING", effectiveFrom: new Date().toISOString().slice(0, 10), isActive: true }}>
          <Form.Item name="code" label="Mã rule" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="version" label="Version" rules={[{ required: true }]}><InputNumber min={1} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="name" label="Tên rule" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="severity" label="Mức cảnh báo" rules={[{ required: true }]}>
            <Select options={["INFO", "WARNING", "HIGH", "CRITICAL"].map((value) => ({ value, label: value }))} />
          </Form.Item>
          <div className={styles.matchGrid}>
            <Form.Item name="thresholdAmount" label="Ngưỡng tiền"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
            <Form.Item name="thresholdDays" label="Ngưỡng ngày"><InputNumber min={0} style={{ width: "100%" }} /></Form.Item>
            <Form.Item name="effectiveFrom" label="Hiệu lực từ" rules={[{ required: true }]}><Input type="date" /></Form.Item>
            <Form.Item name="effectiveTo" label="Hiệu lực đến"><Input type="date" /></Form.Item>
          </div>
          <Form.Item name="description" label="Mô tả"><Input.TextArea rows={3} /></Form.Item>
          <Form.Item name="isActive" valuePropName="checked"><Checkbox>Đang áp dụng</Checkbox></Form.Item>
        </Form>
      </Modal>
        </>
      ) : null}
    </div>
  );
}
