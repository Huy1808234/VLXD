"use client";

import { useEffect, useMemo, useTransition } from "react";
import { Alert, Button, Form, Input, InputNumber, Select, Table, message as antdMessage } from "antd";
import type { ColumnsType } from "antd/es/table";
import { BankOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { recordCustomerPayment } from "@/data/receivables/actions";
import type { CustomerPaymentFormInvoice, ReceivableCustomer } from "@/data/receivables/actions";
import styles from "../ReceivablesWorkspace.module.css";
import { formatDate, formatMoney } from "../thu-tien/components/CustomerPaymentFormat";

type Props = {
  customers: ReceivableCustomer[];
  openInvoices: CustomerPaymentFormInvoice[];
  paymentMethods: { value: string; label: string }[];
  contractWarnings: string[];
  customerId?: string;
};

type PaymentFormValues = {
  customerId: string;
  amount: number;
  paymentDate: string;
  paymentMethod: "CASH" | "BANK_TRANSFER" | "CARD" | "OFFSET" | "OTHER";
  referenceNo?: string;
  note?: string;
  idempotencyKey: string;
};

type AllocationPreviewRow = CustomerPaymentFormInvoice & {
  allocated_amount: number;
  remaining_after: number;
};

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function newIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function friendlyActionError(message: string) {
  const rawSignals = ["schema cache", "does not exist", "duplicate key", "violates", "foreign key", "Could not find", "concurrency"];
  return rawSignals.some((signal) => message.includes(signal))
    ? "Không thể hoàn tất thao tác. Backend đã từ chối để bảo toàn allocation/outstanding hoặc tránh ghi trùng."
    : message;
}

function buildFifoPreview(invoices: CustomerPaymentFormInvoice[], amount: number): AllocationPreviewRow[] {
  let remaining = Number(amount ?? 0);
  return invoices.map((invoice) => {
    const allocated = Math.max(0, Math.min(remaining, invoice.outstanding_amount));
    remaining = Math.max(0, remaining - allocated);
    return { ...invoice, allocated_amount: allocated, remaining_after: remaining };
  }).filter((invoice) => invoice.allocated_amount > 0);
}

export function CustomerPaymentForm({ customers, openInvoices, paymentMethods, contractWarnings, customerId }: Props) {
  const router = useRouter();
  const [form] = Form.useForm<PaymentFormValues>();
  const [pending, startTransition] = useTransition();
  const selectedCustomerId = Form.useWatch("customerId", form);
  const amount = Number(Form.useWatch("amount", form) ?? 0);

  const customerOptions = customers.map((customer) => ({
    value: customer.id,
    label: customer.code ? `${customer.code} - ${customer.full_name}` : customer.full_name,
  }));

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);
  const customerInvoices = useMemo(() => openInvoices
    .filter((invoice) => invoice.customer_id === selectedCustomerId)
    .sort((left, right) => String(left.due_date ?? left.invoice_date).localeCompare(String(right.due_date ?? right.invoice_date))), [openInvoices, selectedCustomerId]);
  const allocationPreview = useMemo(() => buildFifoPreview(customerInvoices, amount), [customerInvoices, amount]);
  const allocatedAmount = allocationPreview.reduce((sum, invoice) => sum + invoice.allocated_amount, 0);
  const unappliedAmount = Math.max(0, amount - allocatedAmount);

  useEffect(() => {
    form.setFieldsValue({
      customerId,
      paymentDate: todayInput(),
      paymentMethod: "CASH",
      idempotencyKey: newIdempotencyKey(),
    });
  }, [customerId, form, paymentMethods]);

  const columns: ColumnsType<AllocationPreviewRow> = [
    { title: "Sales Invoice", dataIndex: "code", width: 150 },
    { title: "Invoice date", dataIndex: "invoice_date", width: 130, render: formatDate },
    { title: "Due date", dataIndex: "due_date", width: 130, render: formatDate },
    { title: "Outstanding", dataIndex: "outstanding_amount", align: "right", width: 150, render: (value: number) => <span className={styles.money}>{formatMoney(value)}</span> },
    { title: "Allocated amount", dataIndex: "allocated_amount", align: "right", width: 160, render: (value: number) => <span className={styles.money}>{formatMoney(value)}</span> },
  ];

  return (
    <Form
      form={form}
      layout="vertical"
      onFinish={(values) => {
        if (pending) return;
        startTransition(async () => {
          const result = await recordCustomerPayment(values);
          if (!result.success) {
            antdMessage.open({ type: "error", content: friendlyActionError(result.error) });
            return;
          }
          antdMessage.open({ type: "success", content: "Đã ghi nhận thu tiền sau khi backend transaction hoàn tất." });
          router.push("/cong-no-khach-hang/thu-tien");
          router.refresh();
        });
      }}
    >
      <div className={styles.stack}>
        {contractWarnings.length > 0 ? (
          <Alert type="warning" showIcon message="Contract backend hiện tại" description={contractWarnings.join(" ")} />
        ) : null}

        <div className={styles.formSurface}>
          <h2 className={styles.drawerTitle}>A. Payment information</h2>
          <div className={styles.formGrid}>
            <Form.Item name="customerId" label="Khách hàng" rules={[{ required: true, message: "Chọn khách hàng." }]}>
              <Select showSearch optionFilterProp="label" options={customerOptions} />
            </Form.Item>
            <Form.Item name="amount" label="Số tiền nhận" rules={[{ required: true, message: "Nhập số tiền." }]}>
              <InputNumber min={1} precision={0} style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item name="paymentDate" label="Ngày thu" rules={[{ required: true, message: "Chọn ngày thu." }]}>
              <Input type="date" />
            </Form.Item>
            <Form.Item name="paymentMethod" label="Phương thức">
              <Select options={paymentMethods} />
            </Form.Item>
            <Form.Item label="Cash/bank account">
              <Input disabled placeholder="RPC record_customer_payment chưa nhận bank_account_id" />
            </Form.Item>
            <Form.Item name="referenceNo" label="Reference ngân hàng">
              <Input maxLength={120} />
            </Form.Item>
          </div>
          <Form.Item name="note" label="Nội dung thanh toán / ghi chú">
            <Input.TextArea rows={3} maxLength={500} />
          </Form.Item>
          <Form.Item label="Evidence">
            <Input disabled placeholder="Chưa có evidence/attachment contract cho customer_payments" />
          </Form.Item>
          <Form.Item name="idempotencyKey" hidden><Input /></Form.Item>
        </div>

        <div className={styles.formSurface}>
          <h2 className={styles.drawerTitle}>B. Allocation</h2>
          <p className={styles.subtitle}>Preview FIFO theo invoice còn nợ của khách hàng. Backend vẫn khóa invoice và validate lại outstanding/concurrency khi submit.</p>
          <Table
            rowKey="id"
            size="small"
            columns={columns}
            dataSource={allocationPreview}
            pagination={false}
            scroll={{ x: 760 }}
            locale={{ emptyText: selectedCustomerId ? "Khách hàng không có invoice còn nợ hoặc số tiền chưa đủ để phân bổ." : "Chọn khách hàng để xem invoice còn nợ." }}
          />
        </div>

        <div className={styles.formSurface}>
          <h2 className={styles.drawerTitle}>C. Review</h2>
          <div className={styles.detailGrid}>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Khách hàng</div>
              <div className={styles.detailValue}>{selectedCustomer?.full_name ?? "-"}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Tổng tiền nhận</div>
              <div className={styles.detailValue}>{formatMoney(amount)}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Tổng phân bổ</div>
              <div className={styles.detailValue}>{formatMoney(allocatedAmount)}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Phần ứng trước</div>
              <div className={styles.detailValue}>{formatMoney(unappliedAmount)}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Số invoice được áp</div>
              <div className={styles.detailValue}>{allocationPreview.length}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Idempotency</div>
              <div className={styles.detailValue}>Có request key</div>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.formFooter}>
        <Button onClick={() => router.push("/cong-no-khach-hang/thu-tien")}>Hủy</Button>
        <Button type="primary" icon={<BankOutlined />} htmlType="submit" loading={pending} disabled={pending}>Ghi nhận thu tiền</Button>
      </div>
    </Form>
  );
}
