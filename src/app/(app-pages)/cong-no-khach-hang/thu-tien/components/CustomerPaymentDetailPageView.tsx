"use client";

import { Alert, Button, Descriptions, List, Space, Timeline } from "antd";
import { ArrowLeftOutlined, BankOutlined } from "@ant-design/icons";
import Link from "next/link";
import type { CustomerPaymentDetailData } from "@/data/receivables/actions";
import styles from "../../ReceivablesWorkspace.module.css";
import { AllocationStatusTag, formatDate, formatMoney, paymentMethodLabel, PaymentStatusTag } from "./CustomerPaymentFormat";

export function CustomerPaymentDetailPageView({ data }: { data: CustomerPaymentDetailData }) {
  const { payment } = data;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <div className={styles.breadcrumb}>Công nợ khách / Thu tiền khách / {payment.code}</div>
          <h1 className={styles.title}>{payment.code}</h1>
          <p className={styles.subtitle}>Truy vết payment → invoice allocations → receivable ledger → evidence/audit.</p>
        </div>
        <Space wrap>
          <Link href="/cong-no-khach-hang/thu-tien"><Button icon={<ArrowLeftOutlined />}>Quay lại</Button></Link>
          {data.capabilities.canWrite && payment.status === "POSTED" && payment.unapplied_amount > 0.01 ? (
            <Link href={`/cong-no-khach-hang/thu-tien/ghi-nhan?customerId=${payment.customer_id}`}>
              <Button type="primary" icon={<BankOutlined />}>Phân bổ phần còn lại</Button>
            </Link>
          ) : null}
        </Space>
      </div>

      <div className={styles.formSurface}>
        <Space wrap>
          <PaymentStatusTag value={payment.status} />
          <AllocationStatusTag value={payment.allocation_status} />
        </Space>
        <Descriptions bordered size="small" column={3} style={{ marginTop: 16 }}>
          <Descriptions.Item label="Khách hàng">{payment.customers?.full_name ?? "-"}</Descriptions.Item>
          <Descriptions.Item label="Ngày thu">{formatDate(payment.payment_date)}</Descriptions.Item>
          <Descriptions.Item label="Method/account">{paymentMethodLabel(payment.payment_method)} / {payment.bank_account_label}</Descriptions.Item>
          <Descriptions.Item label="Tổng tiền">{formatMoney(payment.amount)}</Descriptions.Item>
          <Descriptions.Item label="Đã phân bổ">{formatMoney(payment.allocated_amount)}</Descriptions.Item>
          <Descriptions.Item label="Chưa phân bổ">{formatMoney(payment.unapplied_amount)}</Descriptions.Item>
          <Descriptions.Item label="Reference">{payment.reference_no ?? "-"}</Descriptions.Item>
          <Descriptions.Item label="Người tạo/post/reverse" span={2}>{payment.created_by_label} / {payment.voided_by?.slice(0, 8) ?? "-"}</Descriptions.Item>
          <Descriptions.Item label="Ghi chú" span={3}>{payment.note ?? "-"}</Descriptions.Item>
          <Descriptions.Item label="Void note" span={3}>{payment.void_note ?? "-"}</Descriptions.Item>
        </Descriptions>
      </div>

      <div className={styles.formSurface}>
        <h2 className={styles.drawerTitle}>Invoice allocations</h2>
        <List
          dataSource={payment.payment_allocations}
          locale={{ emptyText: payment.unapplied_amount > 0 ? "Payment đang là ứng trước, chưa phân bổ vào invoice." : "Chưa có allocation." }}
          renderItem={(allocation) => (
            <List.Item key={allocation.id}>
              <List.Item.Meta
                title={allocation.sales_invoices?.code ?? allocation.invoice_id}
                description={`Invoice date ${formatDate(allocation.sales_invoices?.invoice_date)} · Due ${formatDate(allocation.sales_invoices?.due_date)} · Status ${allocation.sales_invoices?.status ?? "-"}`}
              />
              <span className={styles.money}>{formatMoney(allocation.allocated_amount)}</span>
            </List.Item>
          )}
        />
      </div>

      <div className={styles.formSurface}>
        <h2 className={styles.drawerTitle}>Receivable ledger</h2>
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

      <Alert type="warning" showIcon message="Evidence/attachment" description={data.contractWarnings[0]} />

      <div className={styles.formSurface}>
        <h2 className={styles.drawerTitle}>Audit timeline</h2>
        <Timeline items={payment.timeline.map((item) => ({ key: item.id, children: `${item.label} · ${formatDate(item.date)}` }))} />
      </div>
    </div>
  );
}
