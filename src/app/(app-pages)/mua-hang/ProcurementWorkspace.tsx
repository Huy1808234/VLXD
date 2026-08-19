"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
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
import type { TabsProps } from "antd";
import {
  AuditOutlined,
  BankOutlined,
  BarcodeOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  FileDoneOutlined,
  InboxOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
  ShoppingCartOutlined,
} from "@ant-design/icons";
import { createCatalogProduct } from "@/data/catalog/actions";
import {
  approvePurchaseOrder,
  createGoodsReceipt,
  createPurchaseInvoice,
  createPurchaseOrder,
  createSupplier,
  createWarehouse,
  postGoodsReceipt,
  postPurchaseInvoice,
  recordSupplierPayment,
  type GoodsReceiptRow,
  type ProcurementProduct,
  type ProcurementSupplier,
  type ProcurementWarehouse,
  type PurchaseInvoiceRow,
  type PurchaseOrderRow,
  type SupplierLedgerEntry,
} from "@/data/procurement/actions";
import styles from "./ProcurementWorkspace.module.css";

type ProcurementData = {
  orders: PurchaseOrderRow[];
  receipts: GoodsReceiptRow[];
  invoices: PurchaseInvoiceRow[];
  suppliers: ProcurementSupplier[];
  products: ProcurementProduct[];
  warehouses: ProcurementWarehouse[];
  ledger: SupplierLedgerEntry[];
  totalDebt: number;
};

type ProcurementCapabilities = {
  canCreatePurchases: boolean;
  canReceiveGoods: boolean;
  canViewFinancials: boolean;
  canPaySuppliers: boolean;
};

type WriteResult = { success: true } | { success: false; error: string };

const currency = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });

const statusLabel: Record<string, string> = {
  DRAFT: "Nháp",
  APPROVED: "Đã duyệt",
  PARTIALLY_RECEIVED: "Nhập một phần",
  RECEIVED: "Đã nhập đủ",
  POSTED: "Đã ghi sổ",
  MATCHED: "Đã khớp",
  REJECTED: "Từ chối",
  CANCELLED: "Đã hủy",
  VOID: "Đã xóa",
};

const statusColor: Record<string, string> = {
  DRAFT: "default",
  APPROVED: "processing",
  PARTIALLY_RECEIVED: "warning",
  RECEIVED: "success",
  POSTED: "success",
  MATCHED: "cyan",
  REJECTED: "error",
  CANCELLED: "default",
  VOID: "default",
};

function StatusTag({ status }: { status: string }) {
  return <Tag color={statusColor[status] ?? "default"}>{statusLabel[status] ?? status}</Tag>;
}

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function moneyValue(value: unknown) {
  return currency.format(Number(value ?? 0));
}

function lineTotal(quantity: unknown, unitPrice: unknown) {
  return Number(quantity ?? 0) * Number(unitPrice ?? 0);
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

function ProcurementWorkspaceContent({ data, capabilities }: { data: ProcurementData; capabilities: ProcurementCapabilities }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const mounted = useSyncExternalStore(subscribeToClientMount, getClientMountedSnapshot, getServerMountedSnapshot);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [warehouseOpen, setWarehouseOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [poOpen, setPoOpen] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<string | undefined>();
  const [selectedInvoicePoId, setSelectedInvoicePoId] = useState<string | undefined>();
  const [supplierForm] = Form.useForm();
  const [warehouseForm] = Form.useForm();
  const [productForm] = Form.useForm();
  const [poForm] = Form.useForm();
  const [receiptForm] = Form.useForm();
  const [invoiceForm] = Form.useForm();
  const [paymentForm] = Form.useForm();

  const productOptions = data.products.map((product) => ({
    value: product.id,
    label: `${product.name} (${product.unit})`,
  }));
  const supplierOptions = data.suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name }));
  const warehouseOptions = data.warehouses.map((warehouse) => ({ value: warehouse.id, label: warehouse.name }));
  const receivableOrders = data.orders.filter((order) => ["APPROVED", "PARTIALLY_RECEIVED"].includes(order.status));
  const invoiceOrders = data.orders.filter((order) => ["PARTIALLY_RECEIVED", "RECEIVED"].includes(order.status));
  const selectedPo = data.orders.find((order) => order.id === selectedPoId);
  const selectedInvoicePo = data.orders.find((order) => order.id === selectedInvoicePoId);
  const postedReceiptsForInvoicePo = data.receipts.filter(
    (receipt) => receipt.po_id === selectedInvoicePoId && receipt.status === "POSTED",
  );

  const metrics = useMemo(() => {
    const waitingInvoice = data.receipts.filter((receipt) =>
      receipt.status === "POSTED" && !data.invoices.some((invoice) => invoice.grn_id === receipt.id && invoice.status === "POSTED"),
    ).length;
    return {
      draftOrders: data.orders.filter((order) => order.status === "DRAFT").length,
      openReceipts: data.receipts.filter((receipt) => receipt.status === "DRAFT").length,
      waitingInvoice,
      totalDebt: data.totalDebt,
    };
  }, [data]);

  function runAction(action: () => Promise<WriteResult>, successText: string, close?: () => void) {
    startTransition(async () => {
      const result = await action();
      if (!result.success) {
        antdMessage.open({ type: "error", content: result.error });
        return;
      }
      close?.();
      antdMessage.open({ type: "success", content: successText });
      router.refresh();
    });
  }

  function runWorkflow(action: () => Promise<void>, successText: string) {
    startTransition(async () => {
      try {
        await action();
        antdMessage.open({ type: "success", content: successText });
        router.refresh();
      } catch (error) {
        antdMessage.open({ type: "error", content: error instanceof Error ? error.message : "Không thể thực hiện nghiệp vụ." });
      }
    });
  }

  function openPurchaseOrder() {
    poForm.setFieldsValue({ items: [{ orderedQuantity: 1 }] });
    setPoOpen(true);
  }

  function openReceipt(order?: PurchaseOrderRow) {
    const sourceOrder = order ?? receivableOrders[0];
    setSelectedPoId(sourceOrder?.id);
    receiptForm.setFieldsValue({
      poId: sourceOrder?.id,
      receivedDate: todayInput(),
      items: sourceOrder?.purchase_order_items.map((item) => ({
        productId: item.product_id,
        receivedQuantity: item.ordered_quantity,
      })) ?? [{ receivedQuantity: 1 }],
    });
    setReceiptOpen(true);
  }

  function openInvoice(receipt?: GoodsReceiptRow) {
    const sourceReceipt = receipt ?? data.receipts.find((item) => item.status === "POSTED");
    const sourcePo = sourceReceipt ? data.orders.find((order) => order.id === sourceReceipt.po_id) : invoiceOrders[0];
    setSelectedInvoicePoId(sourcePo?.id);
    invoiceForm.setFieldsValue({
      poId: sourcePo?.id,
      grnId: sourceReceipt?.id,
      items: sourceReceipt?.goods_receipt_items.map((item) => {
        const poLine = sourcePo?.purchase_order_items.find((line) => line.product_id === item.product_id);
        return {
          productId: item.product_id,
          invoicedQuantity: item.received_quantity,
          unitPrice: poLine?.unit_price ?? 0,
        };
      }) ?? [{ invoicedQuantity: 1 }],
    });
    setInvoiceOpen(true);
  }

  const orderColumns: ColumnsType<PurchaseOrderRow> = [
    { title: "PO", dataIndex: "code", fixed: "left", width: 150, render: (value) => <strong>{value}</strong> },
    { title: "Nhà cung cấp", render: (_, order) => order.suppliers?.name ?? "Chưa có" },
    {
      title: "Tổng tiền",
      dataIndex: "total_amount",
      align: "right",
      render: (value) => capabilities.canViewFinancials ? moneyValue(value) : <span className={styles.muted}>Ẩn theo quyền</span>,
    },
    { title: "Trạng thái", dataIndex: "status", width: 160, render: (status) => <StatusTag status={status} /> },
    {
      title: "Thao tác",
      width: 210,
      render: (_, order) => (
        <Space>
          {capabilities.canCreatePurchases && order.status === "DRAFT" && (
            <Button size="small" type="primary" onClick={() => runWorkflow(() => approvePurchaseOrder(order.id), "Đã duyệt PO.")}>
              Duyệt
            </Button>
          )}
          {capabilities.canReceiveGoods && ["APPROVED", "PARTIALLY_RECEIVED"].includes(order.status) && (
            <Button size="small" icon={<InboxOutlined />} onClick={() => openReceipt(order)}>
              Nhập kho
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const receiptColumns: ColumnsType<GoodsReceiptRow> = [
    { title: "Phiếu nhập", dataIndex: "code", width: 160, render: (value) => <strong>{value}</strong> },
    { title: "PO", render: (_, receipt) => receipt.purchase_orders?.code ?? "Chưa có" },
    { title: "Kho/Bãi", render: (_, receipt) => receipt.warehouses?.name ?? "Chưa có" },
    { title: "Ngày nhận", dataIndex: "received_date", width: 120 },
    { title: "Trạng thái", dataIndex: "status", width: 150, render: (status) => <StatusTag status={status} /> },
    {
      title: "Thao tác",
      width: 220,
      render: (_, receipt) => (
        <Space>
          {capabilities.canReceiveGoods && receipt.status === "DRAFT" && (
            <Button size="small" type="primary" onClick={() => runWorkflow(() => postGoodsReceipt(receipt.id), "Đã ghi sổ nhập kho.")}>
              Ghi sổ
            </Button>
          )}
          {capabilities.canCreatePurchases && receipt.status === "POSTED" && (
            <Button size="small" icon={<FileDoneOutlined />} onClick={() => openInvoice(receipt)}>
              Hóa đơn
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const invoiceColumns: ColumnsType<PurchaseInvoiceRow> = [
    { title: "Hóa đơn", dataIndex: "invoice_no", width: 150, render: (value) => <strong>{value}</strong> },
    { title: "Nhà cung cấp", render: (_, invoice) => invoice.suppliers?.name ?? "Chưa có" },
    { title: "PO / GRN", render: (_, invoice) => `${invoice.purchase_orders?.code ?? "-"} / ${invoice.goods_receipt_notes?.code ?? "-"}` },
    { title: "Tổng tiền", dataIndex: "total_amount", align: "right", render: moneyValue },
    { title: "Trạng thái", dataIndex: "status", width: 150, render: (status) => <StatusTag status={status} /> },
    {
      title: "Thao tác",
      width: 150,
      render: (_, invoice) => capabilities.canCreatePurchases && ["DRAFT", "MATCHED"].includes(invoice.status) ? (
        <Button size="small" type="primary" onClick={() => runWorkflow(() => postPurchaseInvoice(invoice.id), "Đã ghi nhận công nợ nhà cung cấp.")}>
          Ghi công nợ
        </Button>
      ) : null,
    },
  ];

  const supplierColumns: ColumnsType<ProcurementSupplier> = [
    { title: "Nhà cung cấp", dataIndex: "name", render: (value) => <strong>{value}</strong> },
    { title: "MST", dataIndex: "tax_code", render: (value) => value || <span className={styles.muted}>Không có</span> },
    { title: "Điện thoại", dataIndex: "phone", render: (value) => value || <span className={styles.muted}>Không có</span> },
    { title: "Công nợ", dataIndex: "debt_balance", align: "right", render: moneyValue },
    {
      title: "Thanh toán",
      width: 140,
      render: (_, supplier) => capabilities.canPaySuppliers && Number(supplier.debt_balance) > 0 ? (
        <Button
          size="small"
          onClick={() => {
            paymentForm.setFieldsValue({ supplierId: supplier.id, paymentDate: todayInput() });
            setPaymentOpen(true);
          }}
        >
          Ghi trả
        </Button>
      ) : null,
    },
  ];

  const tabItems: TabsProps["items"] = [
    {
      key: "orders",
      label: <span><ShoppingCartOutlined /> Đơn đặt hàng</span>,
      children: (
        <Table
          rowKey="id"
          size="small"
          columns={orderColumns}
          dataSource={data.orders}
          loading={pending}
          scroll={{ x: "max-content" }}
          expandable={{
            expandedRowRender: (order) => (
              <ul className={styles.detailList}>
                {order.purchase_order_items.map((item) => (
                  <li key={item.id}>
                    {item.products?.name ?? item.product_id}: {numberFormat.format(Number(item.ordered_quantity))} {item.products?.unit ?? ""}
                    {capabilities.canViewFinancials ? ` × ${moneyValue(item.unit_price)}` : ""}
                  </li>
                ))}
              </ul>
            ),
          }}
        />
      ),
    },
    {
      key: "receipts",
      label: <span><InboxOutlined /> Phiếu nhập kho</span>,
      children: (
        <Table
          rowKey="id"
          size="small"
          columns={receiptColumns}
          dataSource={data.receipts}
          loading={pending}
          scroll={{ x: "max-content" }}
          expandable={{
            expandedRowRender: (receipt) => (
              <ul className={styles.detailList}>
                {receipt.goods_receipt_items.map((item) => (
                  <li key={item.id}>
                    {item.products?.name ?? item.product_id}: {numberFormat.format(Number(item.received_quantity))} {item.products?.unit ?? ""}
                    {item.batch_no ? ` · Lô ${item.batch_no}` : ""}
                    {item.expiry_date ? ` · HSD ${item.expiry_date}` : ""}
                  </li>
                ))}
              </ul>
            ),
          }}
        />
      ),
    },
  ];

  if (capabilities.canViewFinancials) {
    tabItems.push(
      {
        key: "invoices",
        label: <span><FileDoneOutlined /> Hóa đơn mua</span>,
        children: (
          <Table
            rowKey="id"
            size="small"
            columns={invoiceColumns}
            dataSource={data.invoices}
            loading={pending}
            scroll={{ x: "max-content" }}
            expandable={{
              expandedRowRender: (invoice) => (
                <ul className={styles.detailList}>
                  {invoice.purchase_invoice_items.map((item) => (
                    <li key={item.id}>
                      {item.products?.name ?? item.product_id}: {numberFormat.format(Number(item.invoiced_quantity))} {item.products?.unit ?? ""} × {moneyValue(item.unit_price)}
                    </li>
                  ))}
                </ul>
              ),
            }}
          />
        ),
      },
      {
        key: "suppliers",
        label: <span><BankOutlined /> Nhà cung cấp</span>,
        children: <Table rowKey="id" size="small" columns={supplierColumns} dataSource={data.suppliers} loading={pending} scroll={{ x: "max-content" }} />,
      },
      {
        key: "ledger",
        label: <span><AuditOutlined /> Sổ công nợ</span>,
        children: (
          <Table
            rowKey="id"
            size="small"
            dataSource={data.ledger}
            scroll={{ x: "max-content" }}
            columns={[
              { title: "Ngày", dataIndex: "entry_date", width: 120 },
              { title: "Nhà cung cấp", render: (_, entry) => entry.suppliers?.name ?? "Chưa có" },
              { title: "Loại", dataIndex: "entry_type", width: 120 },
              { title: "Tăng nợ", dataIndex: "credit_amount", align: "right", render: moneyValue },
              { title: "Giảm nợ", dataIndex: "debit_amount", align: "right", render: moneyValue },
              { title: "Ghi chú", dataIndex: "note" },
            ]}
          />
        ),
      },
    );
  }

  return (
      <main className={styles.page}>
        <section className={styles.header}>
          <div>
            <div className={styles.eyebrow}>Procurement 3-Way Matching</div>
            <h1 className={styles.title}>Mua hàng, nhập kho & công nợ NCC</h1>
            <p className={styles.subtitle}>
              Quản lý khép kín từ PO, phiếu nhập kho thực tế đến hóa đơn mua hàng. Công nợ chỉ được ghi nhận sau khi hóa đơn khớp giá PO và số lượng GRN.
            </p>
          </div>
          {(capabilities.canCreatePurchases || capabilities.canReceiveGoods) && (
            <div className={styles.actions}>
              {capabilities.canCreatePurchases && <Button icon={<BankOutlined />} onClick={() => setSupplierOpen(true)}>NCC</Button>}
              {capabilities.canCreatePurchases && <Button icon={<BarcodeOutlined />} onClick={() => setProductOpen(true)}>Vật tư</Button>}
              {capabilities.canReceiveGoods && <Button icon={<InboxOutlined />} onClick={() => setWarehouseOpen(true)}>Kho/Bãi</Button>}
              {capabilities.canCreatePurchases && <Button type="primary" icon={<PlusOutlined />} onClick={openPurchaseOrder}>Tạo PO</Button>}
              {capabilities.canReceiveGoods && <Button icon={<InboxOutlined />} onClick={() => openReceipt()}>Tạo GRN</Button>}
              {capabilities.canCreatePurchases && <Button icon={<FileDoneOutlined />} onClick={() => openInvoice()}>Tạo hóa đơn</Button>}
            </div>
          )}
        </section>

        <section className={styles.metrics}>
          <div className={styles.metricCard}>
            <div className={styles.metricLabel}>PO chờ duyệt</div>
            <div className={styles.metricValue}>{metrics.draftOrders}</div>
            <div className={styles.metricHint}>Cần duyệt trước khi nhận hàng</div>
          </div>
          <div className={styles.metricCard}>
            <div className={styles.metricLabel}>GRN nháp</div>
            <div className={styles.metricValue}>{metrics.openReceipts}</div>
            <div className={styles.metricHint}>Chưa cộng tồn kho</div>
          </div>
          <div className={styles.metricCard}>
            <div className={styles.metricLabel}>Chờ hóa đơn</div>
            <div className={styles.metricValue}>{metrics.waitingInvoice}</div>
            <div className={styles.metricHint}>Đã nhập kho, chưa ghi công nợ</div>
          </div>
          <div className={styles.metricCard}>
            <div className={styles.metricLabel}>Tổng công nợ NCC</div>
            <div className={styles.metricValue}>{capabilities.canViewFinancials ? currency.format(metrics.totalDebt) : "Ẩn"}</div>
            <div className={styles.metricHint}>{capabilities.canViewFinancials ? "Theo sổ công nợ đã ghi" : "Chỉ kế toán/mua hàng được xem"}</div>
          </div>
        </section>

        <section className={styles.surface}>
          <div className={styles.toolbar}>
            <div>
              <div className={styles.toolbarTitle}>Bàn làm việc mua hàng</div>
              <div className={styles.toolbarMeta}>PO → GRN → Invoice → Accounts Payable</div>
            </div>
            <Tag icon={<SafetyCertificateOutlined />} color="cyan">RBAC active</Tag>
          </div>
          <Tabs
            style={{ padding: "0 16px 16px" }}
            items={tabItems}
          />
        </section>

        {mounted ? (
          <>
        <Modal title="Thêm nhà cung cấp" open={supplierOpen} onCancel={() => setSupplierOpen(false)} footer={null} forceRender destroyOnHidden>
          <Form form={supplierForm} layout="vertical" onFinish={(values) => runAction(() => createSupplier(values), "Đã tạo nhà cung cấp.", () => { setSupplierOpen(false); supplierForm.resetFields(); })}>
            <Form.Item name="name" label="Tên nhà cung cấp" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="tax_code" label="Mã số thuế">
              <Input />
            </Form.Item>
            <Form.Item name="phone" label="Điện thoại">
              <Input />
            </Form.Item>
            <Form.Item name="address" label="Địa chỉ">
              <Input.TextArea rows={2} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={pending}>Lưu NCC</Button>
          </Form>
        </Modal>

        <Modal title="Thêm kho/bãi" open={warehouseOpen} onCancel={() => setWarehouseOpen(false)} footer={null} forceRender destroyOnHidden>
          <Form form={warehouseForm} layout="vertical" onFinish={(values) => runAction(() => createWarehouse(values), "Đã tạo kho/bãi.", () => { setWarehouseOpen(false); warehouseForm.resetFields(); })}>
            <Form.Item name="name" label="Tên kho/bãi" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="address" label="Địa chỉ">
              <Input.TextArea rows={2} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={pending}>Lưu kho/bãi</Button>
          </Form>
        </Modal>

        <Modal title="Thêm vật tư" open={productOpen} onCancel={() => setProductOpen(false)} footer={null} forceRender destroyOnHidden>
          <Form
            form={productForm}
            layout="vertical"
            initialValues={{ unit: "Bao", retailPrice: 0, wholesalePrice: 0, minStockThreshold: 0 }}
            onFinish={(values) => runAction(() => createCatalogProduct(values), "Đã tạo vật tư.", () => { setProductOpen(false); productForm.resetFields(); })}
          >
            <Form.Item name="name" label="Tên vật tư" rules={[{ required: true }]}>
              <Input placeholder="Xi măng PCB40, Cát xây tô, Sơn nội thất..." />
            </Form.Item>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Form.Item name="unit" label="Đơn vị tính" rules={[{ required: true }]}>
                <Select
                  showSearch
                  options={["Bao", "Tấn", "Khối", "Viên", "Thùng", "Lon", "Kg", "Mét"].map((unit) => ({ value: unit, label: unit }))}
                />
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
            <Button type="primary" icon={<BarcodeOutlined />} htmlType="submit" loading={pending}>Lưu vật tư</Button>
          </Form>
        </Modal>

        <Modal title="Lập đơn đặt hàng (PO)" open={poOpen} onCancel={() => setPoOpen(false)} footer={null} width={860} forceRender destroyOnHidden>
          <Form form={poForm} layout="vertical" onFinish={(values) => runAction(() => createPurchaseOrder(values), "Đã tạo PO.", () => { setPoOpen(false); poForm.resetFields(); })}>
            <Space.Compact style={{ width: "100%", gap: 12 }}>
              <Form.Item name="code" label="Mã PO" style={{ flex: 1 }}>
                <Input placeholder="Tự sinh nếu bỏ trống" />
              </Form.Item>
              <Form.Item name="supplierId" label="Nhà cung cấp" rules={[{ required: true }]} style={{ flex: 1.6 }}>
                <Select showSearch optionFilterProp="label" options={supplierOptions} />
              </Form.Item>
            </Space.Compact>
            <Form.List name="items">
              {(fields, { add, remove }) => (
                <Space orientation="vertical" style={{ width: "100%" }}>
                  {fields.map((field) => {
                    const { key, ...fieldProps } = field;
                    return (
                      <div className={styles.lineGrid} key={key}>
                        <Form.Item {...fieldProps} name={[field.name, "productId"]} rules={[{ required: true }]}>
                          <Select placeholder="Vật tư" showSearch optionFilterProp="label" options={productOptions} />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "orderedQuantity"]} rules={[{ required: true }]}>
                          <InputNumber min={0.001} precision={3} style={{ width: "100%" }} placeholder="SL đặt" />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "unitPrice"]} rules={[{ required: true }]}>
                          <InputNumber min={0} precision={0} style={{ width: "100%" }} placeholder="Đơn giá" />
                        </Form.Item>
                        <Tooltip title="Xóa dòng">
                          <Button icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                        </Tooltip>
                      </div>
                    );
                  })}
                  <Space>
                    <Button icon={<PlusOutlined />} onClick={() => add({ orderedQuantity: 1 })}>Thêm dòng</Button>
                    <Button icon={<BarcodeOutlined />} onClick={() => setProductOpen(true)}>Tạo vật tư</Button>
                  </Space>
                </Space>
              )}
            </Form.List>
            <Button type="primary" htmlType="submit" loading={pending} style={{ marginTop: 18 }}>Lưu PO nháp</Button>
          </Form>
        </Modal>

        <Modal title="Lập phiếu nhập kho (GRN)" open={receiptOpen} onCancel={() => setReceiptOpen(false)} footer={null} width={1040} forceRender destroyOnHidden>
          <Form form={receiptForm} layout="vertical" onFinish={(values) => runAction(() => createGoodsReceipt(values), "Đã tạo phiếu nhập kho.", () => { setReceiptOpen(false); receiptForm.resetFields(); })}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr 1fr 1fr", gap: 12 }}>
              <Form.Item name="code" label="Mã GRN">
                <Input placeholder="Tự sinh nếu bỏ trống" />
              </Form.Item>
              <Form.Item name="poId" label="PO đã duyệt" rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={receivableOrders.map((order) => ({ value: order.id, label: `${order.code} - ${order.suppliers?.name ?? ""}` }))}
                  onChange={(value) => {
                    const order = data.orders.find((item) => item.id === value);
                    setSelectedPoId(value);
                    receiptForm.setFieldValue("items", order?.purchase_order_items.map((item) => ({ productId: item.product_id, receivedQuantity: item.ordered_quantity })) ?? []);
                  }}
                />
              </Form.Item>
              <Form.Item name="warehouseId" label="Kho/Bãi" rules={[{ required: true }]}>
                <Select showSearch optionFilterProp="label" options={warehouseOptions} />
              </Form.Item>
              <Form.Item name="receivedDate" label="Ngày nhận" rules={[{ required: true }]}>
                <Input type="date" />
              </Form.Item>
            </div>
            <Form.List name="items">
              {(fields, { add, remove }) => (
                <Space orientation="vertical" style={{ width: "100%" }}>
                  {fields.map((field) => {
                    const { key, ...fieldProps } = field;
                    return (
                      <div className={styles.receiptLineGrid} key={key}>
                        <Form.Item {...fieldProps} name={[field.name, "productId"]} rules={[{ required: true }]}>
                          <Select placeholder="Vật tư" showSearch optionFilterProp="label" options={(selectedPo?.purchase_order_items ?? []).map((item) => ({ value: item.product_id, label: `${item.products?.name ?? item.product_id} (${item.products?.unit ?? ""})` }))} />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "receivedQuantity"]} rules={[{ required: true }]}>
                          <InputNumber min={0.001} precision={3} style={{ width: "100%" }} placeholder="SL nhận" />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "batchNo"]}>
                          <Input placeholder="Lô" />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "expiryDate"]}>
                          <Input type="date" />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "note"]}>
                          <Input placeholder="Ghi chú" />
                        </Form.Item>
                        <Tooltip title="Xóa dòng">
                          <Button icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                        </Tooltip>
                      </div>
                    );
                  })}
                  <Button icon={<PlusOutlined />} onClick={() => add({ receivedQuantity: 1 })}>Thêm dòng</Button>
                </Space>
              )}
            </Form.List>
            <Button type="primary" htmlType="submit" loading={pending} style={{ marginTop: 18 }}>Lưu GRN nháp</Button>
          </Form>
        </Modal>

        <Modal title="Lập hóa đơn mua hàng" open={invoiceOpen} onCancel={() => setInvoiceOpen(false)} footer={null} width={900} forceRender destroyOnHidden>
          <Form form={invoiceForm} layout="vertical" onFinish={(values) => runAction(() => createPurchaseInvoice(values), "Đã tạo hóa đơn mua hàng.", () => { setInvoiceOpen(false); invoiceForm.resetFields(); })}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr 1.3fr", gap: 12 }}>
              <Form.Item name="invoiceNo" label="Số hóa đơn" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item name="poId" label="PO" rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={invoiceOrders.map((order) => ({ value: order.id, label: `${order.code} - ${order.suppliers?.name ?? ""}` }))}
                  onChange={(value) => {
                    setSelectedInvoicePoId(value);
                    invoiceForm.setFieldValue("grnId", undefined);
                    invoiceForm.setFieldValue("items", []);
                  }}
                />
              </Form.Item>
              <Form.Item name="grnId" label="Phiếu nhập đã ghi sổ" rules={[{ required: true }]}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  options={postedReceiptsForInvoicePo.map((receipt) => ({ value: receipt.id, label: receipt.code }))}
                  onChange={(value) => {
                    const receipt = data.receipts.find((item) => item.id === value);
                    invoiceForm.setFieldValue("items", receipt?.goods_receipt_items.map((item) => {
                      const poLine = selectedInvoicePo?.purchase_order_items.find((line) => line.product_id === item.product_id);
                      return { productId: item.product_id, invoicedQuantity: item.received_quantity, unitPrice: poLine?.unit_price ?? 0 };
                    }) ?? []);
                  }}
                />
              </Form.Item>
            </div>
            <Form.List name="items">
              {(fields, { add, remove }) => (
                <Space orientation="vertical" style={{ width: "100%" }}>
                  {fields.map((field) => {
                    const { key, ...fieldProps } = field;
                    return (
                      <div className={styles.lineGrid} key={key}>
                        <Form.Item {...fieldProps} name={[field.name, "productId"]} rules={[{ required: true }]}>
                          <Select placeholder="Vật tư" showSearch optionFilterProp="label" options={productOptions} />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "invoicedQuantity"]} rules={[{ required: true }]}>
                          <InputNumber min={0.001} precision={3} style={{ width: "100%" }} placeholder="SL hóa đơn" />
                        </Form.Item>
                        <Form.Item {...fieldProps} name={[field.name, "unitPrice"]} rules={[{ required: true }]}>
                          <InputNumber min={0} precision={0} style={{ width: "100%" }} placeholder="Đơn giá" />
                        </Form.Item>
                        <Tooltip title="Xóa dòng">
                          <Button icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
                        </Tooltip>
                      </div>
                    );
                  })}
                  <Space>
                    <Button icon={<PlusOutlined />} onClick={() => add({ invoicedQuantity: 1 })}>Thêm dòng</Button>
                    <Button icon={<BarcodeOutlined />} onClick={() => setProductOpen(true)}>Tạo vật tư</Button>
                  </Space>
                </Space>
              )}
            </Form.List>
            <Form.Item shouldUpdate noStyle>
              {() => {
                const items = invoiceForm.getFieldValue("items") ?? [];
                const total = items.reduce((sum: number, item: { invoicedQuantity?: number; unitPrice?: number }) => sum + lineTotal(item?.invoicedQuantity, item?.unitPrice), 0);
                return <div style={{ marginTop: 12, fontWeight: 700 }}>Tổng hóa đơn: {currency.format(total)}</div>;
              }}
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={pending} style={{ marginTop: 18 }}>Lưu hóa đơn</Button>
          </Form>
        </Modal>

        <Modal title="Ghi nhận thanh toán NCC" open={paymentOpen} onCancel={() => setPaymentOpen(false)} footer={null} forceRender destroyOnHidden>
          <Form form={paymentForm} layout="vertical" onFinish={(values) => runAction(() => recordSupplierPayment(values), "Đã ghi nhận thanh toán.", () => { setPaymentOpen(false); paymentForm.resetFields(); })}>
            <Form.Item name="supplierId" label="Nhà cung cấp" rules={[{ required: true }]}>
              <Select options={supplierOptions} />
            </Form.Item>
            <Form.Item name="amount" label="Số tiền" rules={[{ required: true }]}>
              <InputNumber min={1} precision={0} style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item name="paymentDate" label="Ngày thanh toán" rules={[{ required: true }]}>
              <Input type="date" />
            </Form.Item>
            <Form.Item name="note" label="Ghi chú">
              <Input.TextArea rows={3} />
            </Form.Item>
            <Button type="primary" icon={<CheckCircleOutlined />} htmlType="submit" loading={pending}>Ghi thanh toán</Button>
          </Form>
        </Modal>
          </>
        ) : null}
      </main>
  );
}

export function ProcurementWorkspace(props: { data: ProcurementData; capabilities: ProcurementCapabilities }) {
  return <ProcurementWorkspaceContent {...props} />;
}
