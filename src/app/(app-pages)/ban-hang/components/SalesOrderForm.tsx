"use client";

import { useEffect, useMemo, useTransition } from "react";
import { Alert, Button, Form, Input, InputNumber, Select, Space, Table, message as antdMessage } from "antd";
import { DeleteOutlined, PlusOutlined, SaveOutlined } from "@ant-design/icons";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { createSalesOrder } from "@/data/sales-workflow/actions";
import type { SalesProduct, StockAvailabilityRow } from "@/data/sales-workflow/actions";
import { formatMoney, formatQuantity } from "./SalesOrderStatus";
import styles from "../SalesOrdersWorkspace.module.css";

type FormOptions = {
  customers: {
    id: string;
    code: string | null;
    full_name: string;
    phone: string | null;
    credit_limit?: number | null;
    debt_limit?: number | null;
  }[];
  products: SalesProduct[];
  warehouses: { id: string; name: string }[];
  availability: StockAvailabilityRow[];
  creditProfiles: { customer_id: string; credit_limit: number; current_debt: number; blocked: boolean }[];
  capabilities: { canWriteSales: boolean; canViewPrices: boolean };
};

type SalesOrderFormValues = {
  code?: string;
  customerId: string;
  orderDate: string;
  deliveryAddress?: string;
  warehouseId?: string;
  items: {
    productId: string;
    quantity: number;
    unitPrice: number;
    vatRate: number;
    discountAmount: number;
  }[];
};

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

export function SalesOrderForm({ data }: { data: FormOptions }) {
  const router = useRouter();
  const [form] = Form.useForm<SalesOrderFormValues>();
  const [pending, startTransition] = useTransition();
  const items = Form.useWatch("items", form) ?? [];
  const customerId = Form.useWatch("customerId", form);
  const warehouseId = Form.useWatch("warehouseId", form);

  useEffect(() => {
    form.setFieldsValue({
      orderDate: todayInput(),
      items: [{ quantity: 1, vatRate: 10, discountAmount: 0 }],
    });
  }, [form]);

  const customerOptions = useMemo(() => data.customers.map((customer) => ({
    value: customer.id,
    label: customer.code ? `${customer.code} - ${customer.full_name}` : customer.full_name,
  })), [data.customers]);

  const productOptions = useMemo(() => data.products.map((product) => ({
    value: product.id,
    label: `${product.name} (${product.unit})`,
    product,
  })), [data.products]);

  const warehouseOptions = useMemo(() => data.warehouses.map((warehouse) => ({
    value: warehouse.id,
    label: warehouse.name,
  })), [data.warehouses]);

  const selectedProfile = data.creditProfiles.find((profile) => profile.customer_id === customerId);
  const totalBeforeTax = items.reduce((sum, item) => sum + Math.max(0, Number(item?.quantity ?? 0) * Number(item?.unitPrice ?? 0) - Number(item?.discountAmount ?? 0)), 0);
  const vatAmount = items.reduce((sum, item) => {
    const line = Math.max(0, Number(item?.quantity ?? 0) * Number(item?.unitPrice ?? 0) - Number(item?.discountAmount ?? 0));
    return sum + line * Number(item?.vatRate ?? 0) / 100;
  }, 0);
  const totalAmount = totalBeforeTax + vatAmount;

  const visibleAvailability = data.availability.filter((row) => {
    const selectedProductIds = new Set(items.map((item) => item?.productId).filter(Boolean));
    return selectedProductIds.has(row.product_id) && (!warehouseId || row.warehouse_id === warehouseId);
  });

  const availabilityColumns: ColumnsType<StockAvailabilityRow> = [
    { title: "Kho", dataIndex: "warehouse_name" },
    { title: "Sản phẩm", dataIndex: "product_name" },
    { title: "Tồn", dataIndex: "quantity_on_hand", align: "right", render: formatQuantity },
    { title: "Đã giữ", dataIndex: "reserved_qty", align: "right", render: formatQuantity },
    { title: "Có thể bán", dataIndex: "available_qty", align: "right", render: formatQuantity },
  ];

  function submit(values: SalesOrderFormValues) {
    startTransition(async () => {
      const result = await createSalesOrder({
        code: values.code,
        customerId: values.customerId,
        orderDate: values.orderDate,
        deliveryAddress: values.deliveryAddress,
        items: values.items,
      });

      if (!result.success) {
        antdMessage.open({ type: "error", content: result.error });
        return;
      }

      antdMessage.open({ type: "success", content: "Đã tạo đơn bán hàng." });
      router.push("/ban-hang");
      router.refresh();
    });
  }

  return (
    <Form form={form} layout="vertical" onFinish={submit}>
      <div className={styles.formSurface}>
        <div className={styles.formGrid}>
          <Form.Item name="code" label="Mã Sales Order">
            <Input placeholder="Tự sinh nếu bỏ trống" />
          </Form.Item>
          <Form.Item name="orderDate" label="Ngày đặt" rules={[{ required: true, message: "Chọn ngày đặt." }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="customerId" label="Khách hàng" rules={[{ required: true, message: "Chọn khách hàng." }]}>
            <Select showSearch optionFilterProp="label" options={customerOptions} />
          </Form.Item>
          <Form.Item name="warehouseId" label="Kho kiểm tra tồn">
            <Select allowClear showSearch optionFilterProp="label" options={warehouseOptions} />
          </Form.Item>
          <Form.Item name="deliveryAddress" label="Địa chỉ giao hàng">
            <Input />
          </Form.Item>
        </div>
      </div>

      <div className={styles.formSurface}>
        <Form.List name="items">
          {(fields, { add, remove }) => (
            <Space orientation="vertical" size={8} style={{ width: "100%" }}>
              {fields.map(({ key, name, ...restField }) => (
                <div className={styles.lineGrid} key={key}>
                  <Form.Item {...restField} name={[name, "productId"]} rules={[{ required: true, message: "Chọn sản phẩm." }]}>
                    <Select
                      placeholder="Sản phẩm/UOM"
                      showSearch
                      optionFilterProp="label"
                      options={productOptions}
                      onChange={(productId) => {
                        const product = productOptions.find((option) => option.value === productId)?.product;
                        const currentItems = form.getFieldValue("items") ?? [];
                        currentItems[name] = {
                          ...currentItems[name],
                          unitPrice: product?.retail_price ?? 0,
                          vatRate: product?.vat_rate ?? 10,
                        };
                        form.setFieldsValue({ items: currentItems });
                      }}
                    />
                  </Form.Item>
                  <Form.Item {...restField} name={[name, "quantity"]} rules={[{ required: true, message: "Nhập số lượng." }]}>
                    <InputNumber placeholder="SL" min={0.001} precision={3} style={{ width: "100%" }} />
                  </Form.Item>
                  <Form.Item {...restField} name={[name, "unitPrice"]} rules={[{ required: true, message: "Nhập đơn giá." }]}>
                    <InputNumber placeholder="Đơn giá" min={0} precision={0} style={{ width: "100%" }} disabled={!data.capabilities.canViewPrices} />
                  </Form.Item>
                  <Form.Item {...restField} name={[name, "discountAmount"]}>
                    <InputNumber placeholder="Chiết khấu" min={0} precision={0} style={{ width: "100%" }} disabled={!data.capabilities.canViewPrices} />
                  </Form.Item>
                  <Form.Item {...restField} name={[name, "vatRate"]}>
                    <InputNumber placeholder="VAT %" min={0} max={20} precision={2} style={{ width: "100%" }} />
                  </Form.Item>
                  <Button icon={<DeleteOutlined />} onClick={() => remove(name)} />
                </div>
              ))}
              <Button icon={<PlusOutlined />} onClick={() => add({ quantity: 1, vatRate: 10, discountAmount: 0 })}>Thêm dòng</Button>
            </Space>
          )}
        </Form.List>
      </div>

      <div className={styles.formSurface}>
        <div className={styles.detailGrid}>
          <div className={styles.detailItem}>
            <div className={styles.detailLabel}>Credit check</div>
            <div className={styles.detailValue}>{selectedProfile?.blocked ? "Khách hàng đang bị chặn" : "Kiểm tra chính thức khi xác nhận đơn"}</div>
            <div className={styles.muted}>
              {data.capabilities.canViewPrices ? `Nợ hiện tại ${formatMoney(selectedProfile?.current_debt ?? 0)} / Hạn mức ${formatMoney(selectedProfile?.credit_limit ?? 0)}` : "-"}
            </div>
          </div>
          <div className={styles.detailItem}>
            <div className={styles.detailLabel}>Tổng đơn</div>
            <div className={styles.detailValue}>{data.capabilities.canViewPrices ? formatMoney(totalAmount) : "-"}</div>
            <div className={styles.muted}>{data.capabilities.canViewPrices ? `Trước thuế ${formatMoney(totalBeforeTax)} · VAT ${formatMoney(vatAmount)}` : ""}</div>
          </div>
        </div>
        {visibleAvailability.length > 0 ? (
          <Table
            rowKey={(row) => `${row.warehouse_id}-${row.product_id}`}
            size="small"
            style={{ marginTop: 16 }}
            pagination={false}
            columns={availabilityColumns}
            dataSource={visibleAvailability}
            scroll={{ x: "max-content" }}
          />
        ) : (
          <Alert style={{ marginTop: 16 }} type="info" showIcon message="Chọn sản phẩm để xem tồn khả dụng theo kho." />
        )}
      </div>

      <div className={styles.formFooter}>
        <Button onClick={() => router.push("/ban-hang")}>Hủy</Button>
        <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={pending} disabled={!data.capabilities.canWriteSales}>
          Lưu đơn bán hàng
        </Button>
      </div>
    </Form>
  );
}
