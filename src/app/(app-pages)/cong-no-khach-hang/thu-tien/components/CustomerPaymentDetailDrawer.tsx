"use client";

import { useState, useTransition } from "react";
import { Alert, Button, Descriptions, Drawer, Form, Input, List, Modal, Space, Timeline, message as antdMessage } from "antd";
import { ExportOutlined, RollbackOutlined, SplitCellsOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { voidCustomerPayment } from "@/data/receivables/actions";
import type { CustomerPaymentWorkspaceRow } from "@/data/receivables/actions";
import styles from "../../ReceivablesWorkspace.module.css";
import { AllocationStatusTag, formatDate, formatMoney, paymentMethodLabel, PaymentStatusTag } from "./CustomerPaymentFormat";

type Props = {
  payment: CustomerPaymentWorkspaceRow | null;
  open: boolean;
  canReverse: boolean;
  canWrite: boolean;
  onClose: () => void;
  contractWarnings: string[];
};

function friendlyActionError(message: string) {
  const rawSignals = ["schema cache", "does not exist", "duplicate key", "violates", "foreign key", "Could not find"];
  return rawSignals.some((signal) => message.includes(signal))
    ? "Không thể hoàn tất thao tác. Vui lòng kiểm tra dữ liệu hoặc thử lại."
    : message;
}

export function CustomerPaymentDetailDrawer({ payment, open, canReverse, canWrite, onClose, contractWarnings }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reverseOpen, setReverseOpen] = useState(false);
  const [form] = Form.useForm<{ reason: string }>();

  async function submitReverse() {
    if (!payment) return;
    let values: { reason: string };
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    startTransition(async () => {
      const result = await voidCustomerPayment({ paymentId: payment.id, reason: values.reason });
      if (!result.success) {
        antdMessage.open({ type: "error", content: friendlyActionError(result.error) });
        return;
      }
      antdMessage.open({ type: "success", content: "Đã reverse payment." });
      setReverseOpen(false);
      onClose();
      router.refresh();
    });
  }

  return (
    <Drawer width={760} open={open} onClose={onClose} title={payment ? `Payment ${payment.code}` : "Payment"}>
      {payment ? (
        <Space orientation="vertical" size={18} style={{ width: "100%" }}>
          <div className={styles.drawerHeader}>
            <div>
              <h2 className={styles.drawerTitle}>{payment.code}</h2>
              <Space wrap>
                <PaymentStatusTag value={payment.status} />
                <AllocationStatusTag value={payment.allocation_status} />
              </Space>
            </div>
            <Space wrap>
              <Link href={`/cong-no-khach-hang/thu-tien/${payment.id}`}>
                <Button icon={<ExportOutlined />}>Mở trang đầy đủ</Button>
              </Link>
              {canWrite && payment.status === "POSTED" && payment.unapplied_amount > 0.01 ? (
                <Link href={`/cong-no-khach-hang/thu-tien/ghi-nhan?customerId=${payment.customer_id}`}>
                  <Button icon={<SplitCellsOutlined />}>Phân bổ phần còn lại</Button>
                </Link>
              ) : null}
              {canReverse && payment.status === "POSTED" ? (
                <Button danger icon={<RollbackOutlined />} loading={pending} onClick={() => setReverseOpen(true)}>Reverse payment</Button>
              ) : null}
            </Space>
          </div>

          <Descriptions bordered size="small" column={2}>
            <Descriptions.Item label="Khách hàng">{payment.customers?.full_name ?? "-"}</Descriptions.Item>
            <Descriptions.Item label="Ngày thu">{formatDate(payment.payment_date)}</Descriptions.Item>
            <Descriptions.Item label="Method/account">{paymentMethodLabel(payment.payment_method)} / {payment.bank_account_label}</Descriptions.Item>
            <Descriptions.Item label="Reference">{payment.reference_no ?? "-"}</Descriptions.Item>
            <Descriptions.Item label="Tổng tiền">{formatMoney(payment.amount)}</Descriptions.Item>
            <Descriptions.Item label="Đã phân bổ">{formatMoney(payment.allocated_amount)}</Descriptions.Item>
            <Descriptions.Item label="Chưa phân bổ">{formatMoney(payment.unapplied_amount)}</Descriptions.Item>
            <Descriptions.Item label="Người tạo">{payment.created_by_label}</Descriptions.Item>
            <Descriptions.Item label="Void note" span={2}>{payment.void_note ?? "-"}</Descriptions.Item>
          </Descriptions>

          <div className={styles.section}>
            <h3 className={styles.strong}>Invoice allocations</h3>
            <List
              dataSource={payment.payment_allocations}
              locale={{ emptyText: payment.unapplied_amount > 0 ? "Payment đang là ứng trước, chưa phân bổ vào invoice." : "Chưa có allocation." }}
              renderItem={(allocation) => (
                <List.Item key={allocation.id}>
                  <List.Item.Meta
                    title={allocation.sales_invoices?.code ?? allocation.invoice_id}
                    description={`Invoice date ${formatDate(allocation.sales_invoices?.invoice_date)} · Outstanding ${formatMoney(allocation.sales_invoices?.outstanding_amount ?? 0)}`}
                  />
                  <span className={styles.money}>{formatMoney(allocation.allocated_amount)}</span>
                </List.Item>
              )}
            />
          </div>

          <div className={styles.section}>
            <h3 className={styles.strong}>Cash/bank transaction & ledger</h3>
            <List
              dataSource={payment.ledger_entries}
              locale={{ emptyText: "Chưa thấy ledger entry liên kết payment này." }}
              renderItem={(entry) => (
                <List.Item key={entry.id}>
                  <List.Item.Meta title={`${entry.entry_type} · ${formatDate(entry.entry_date)}`} description={entry.note ?? "-"} />
                  <span className={styles.money}>{formatMoney(entry.credit_amount || entry.debit_amount)}</span>
                </List.Item>
              )}
            />
          </div>

          <Alert type="warning" showIcon message="Evidence/attachment" description={contractWarnings[0]} />

          <div className={styles.section}>
            <h3 className={styles.strong}>Audit timeline</h3>
            <Timeline
              items={payment.timeline.map((item) => ({
                key: item.id,
                children: `${item.label} · ${formatDate(item.date)}`,
              }))}
            />
          </div>
        </Space>
      ) : null}
      <Modal
        title={payment ? `Reverse payment ${payment.code}` : "Reverse payment"}
        open={reverseOpen}
        okText="Reverse payment"
        cancelText="Hủy"
        okButtonProps={{ danger: true, loading: pending }}
        onOk={submitReverse}
        onCancel={() => setReverseOpen(false)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item name="reason" label="Lý do reverse" rules={[{ required: true, message: "Nhập lý do reverse." }]}>
            <Input.TextArea rows={3} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>
    </Drawer>
  );
}
