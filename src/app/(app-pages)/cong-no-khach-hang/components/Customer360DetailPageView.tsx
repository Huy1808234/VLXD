"use client";

import { Button, Table, Tabs } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import Link from "next/link";
import type { ColumnsType } from "antd/es/table";
import type { Customer360DetailData, CustomerPaymentRow, SalesInvoiceRow } from "@/data/receivables/actions";
import { CreditCheckTag, CustomerStatusTag, formatDate, formatMoney } from "./Customer360Format";
import styles from "../ReceivablesWorkspace.module.css";

const invoiceColumns: ColumnsType<SalesInvoiceRow> = [
  { title: "Hóa đơn", dataIndex: "code" },
  { title: "Ngày", dataIndex: "invoice_date", render: formatDate },
  { title: "Hạn thu", dataIndex: "due_date", render: formatDate },
  { title: "Tổng", dataIndex: "total_amount", align: "right", render: formatMoney },
  { title: "Đã thu", dataIndex: "paid_amount", align: "right", render: formatMoney },
  { title: "Còn nợ", dataIndex: "outstanding_amount", align: "right", render: formatMoney },
  { title: "Trạng thái", dataIndex: "status" },
];

const paymentColumns: ColumnsType<CustomerPaymentRow> = [
  { title: "Phiếu thu", dataIndex: "code" },
  { title: "Ngày thu", dataIndex: "payment_date", render: formatDate },
  { title: "Số tiền", dataIndex: "amount", align: "right", render: formatMoney },
  { title: "Đã phân bổ", dataIndex: "allocated_amount", align: "right", render: formatMoney },
  { title: "Ứng trước còn lại", dataIndex: "unapplied_amount", align: "right", render: formatMoney },
  { title: "Trạng thái", dataIndex: "status" },
];

export function Customer360DetailPageView({ data }: { data: Customer360DetailData }) {
  const customer = data.customer;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <div className={styles.breadcrumb}>Công nợ khách / Customer 360 / {customer.code ?? customer.id}</div>
          <h1 className={styles.title}>{customer.full_name}</h1>
          <p className={styles.subtitle}>{customer.phone ?? "Chưa có số điện thoại"} · {customer.address ?? "Chưa có địa chỉ"}</p>
        </div>
        <Link href="/cong-no-khach-hang">
          <Button icon={<ArrowLeftOutlined />}>Quay lại danh sách</Button>
        </Link>
      </div>

      <div className={styles.formSurface}>
        <CustomerStatusTag value={customer.status} />
        {customer.recent_credit_checks[0] ? <CreditCheckTag value={customer.recent_credit_checks[0].result} /> : null}
      </div>

      <div className={styles.detailGrid}>
        <div className={styles.detailItem}>
          <div className={styles.detailLabel}>Outstanding invoices</div>
          <div className={styles.detailValue}>{formatMoney(customer.invoice_outstanding_amount)}</div>
        </div>
        <div className={styles.detailItem}>
          <div className={styles.detailLabel}>Unapplied advance</div>
          <div className={styles.detailValue}>{formatMoney(customer.unapplied_credit_amount)}</div>
        </div>
        <div className={styles.detailItem}>
          <div className={styles.detailLabel}>Net receivable</div>
          <div className={styles.detailValue}>{formatMoney(customer.net_receivable_amount)}</div>
        </div>
        <div className={styles.detailItem}>
          <div className={styles.detailLabel}>Overdue amount</div>
          <div className={styles.detailValue}>{formatMoney(customer.overdue_amount)}</div>
        </div>
        <div className={styles.detailItem}>
          <div className={styles.detailLabel}>Credit limit</div>
          <div className={styles.detailValue}>{formatMoney(customer.credit_limit)}</div>
        </div>
        <div className={styles.detailItem}>
          <div className={styles.detailLabel}>Available credit</div>
          <div className={styles.detailValue}>{formatMoney(customer.available_credit)}</div>
        </div>
      </div>

      <div className={styles.surface}>
        <Tabs
          items={[
            {
              key: "statement",
              label: "Customer statement",
              children: <Table rowKey="id" columns={invoiceColumns} dataSource={data.invoices} pagination={{ pageSize: 10 }} scroll={{ x: "max-content" }} />,
            },
            {
              key: "ledger",
              label: "Receivable ledger",
              children: (
                <Table
                  rowKey="id"
                  dataSource={data.ledgerEntries}
                  pagination={{ pageSize: 10 }}
                  scroll={{ x: "max-content" }}
                  columns={[
                    { title: "Ngày", dataIndex: "entry_date", render: formatDate },
                    { title: "Loại", dataIndex: "entry_type" },
                    { title: "Debit", dataIndex: "debit_amount", align: "right", render: formatMoney },
                    { title: "Credit", dataIndex: "credit_amount", align: "right", render: formatMoney },
                    { title: "Ghi chú", dataIndex: "note", render: (value: string | null) => value ?? "-" },
                  ]}
                />
              ),
            },
            {
              key: "aging",
              label: "Aging detail",
              children: (
                <div className={styles.detailGrid} style={{ padding: 16 }}>
                  <div className={styles.detailItem}><div className={styles.detailLabel}>Chưa đến hạn</div><div className={styles.detailValue}>{formatMoney(customer.not_due)}</div></div>
                  <div className={styles.detailItem}><div className={styles.detailLabel}>1-30 ngày</div><div className={styles.detailValue}>{formatMoney(customer.due_1_30)}</div></div>
                  <div className={styles.detailItem}><div className={styles.detailLabel}>31-60 ngày</div><div className={styles.detailValue}>{formatMoney(customer.due_31_60)}</div></div>
                  <div className={styles.detailItem}><div className={styles.detailLabel}>61-90 ngày</div><div className={styles.detailValue}>{formatMoney(customer.due_61_90)}</div></div>
                  <div className={styles.detailItem}><div className={styles.detailLabel}>Trên 90 ngày</div><div className={styles.detailValue}>{formatMoney(customer.due_over_90)}</div></div>
                </div>
              ),
            },
            { key: "reconciliation", label: "Invoice/payment reconciliation", children: <Table rowKey="id" columns={paymentColumns} dataSource={data.payments} pagination={{ pageSize: 10 }} scroll={{ x: "max-content" }} /> },
            {
              key: "credit",
              label: "Lịch sử credit check",
              children: (
                <Table
                  rowKey="id"
                  dataSource={data.creditLogs}
                  pagination={{ pageSize: 10 }}
                  scroll={{ x: "max-content" }}
                  columns={[
                    { title: "Thời điểm", dataIndex: "checked_at", render: formatDate },
                    { title: "Nợ trước", dataIndex: "current_debt", align: "right", render: formatMoney },
                    { title: "Giao dịch mới", dataIndex: "new_order_amount", align: "right", render: formatMoney },
                    { title: "Dự kiến", dataIndex: "projected_debt", align: "right", render: formatMoney },
                    { title: "Kết quả", dataIndex: "result", render: (value: string) => <CreditCheckTag value={value} /> },
                  ]}
                />
              ),
            },
          ]}
        />
      </div>
    </div>
  );
}
