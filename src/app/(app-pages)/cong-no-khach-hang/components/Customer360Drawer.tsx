"use client";

import { Button, Drawer, Table, Tabs, Timeline } from "antd";
import { BankOutlined, ExportOutlined } from "@ant-design/icons";
import Link from "next/link";
import type { ColumnsType } from "antd/es/table";
import type { Customer360Row, CustomerPaymentRow, SalesInvoiceRow } from "@/data/receivables/actions";
import { CreditCheckTag, CustomerStatusTag, formatDate, formatMoney } from "./Customer360Format";
import styles from "../ReceivablesWorkspace.module.css";

type Props = {
  customer: Customer360Row | null;
  open: boolean;
  canWrite: boolean;
  canViewSensitive: boolean;
  onClose: () => void;
  onPayment: (customer: Customer360Row) => void;
};

const invoiceColumns: ColumnsType<SalesInvoiceRow> = [
  { title: "Hóa đơn", dataIndex: "code" },
  { title: "Hạn thu", dataIndex: "due_date", render: formatDate },
  { title: "Còn nợ", dataIndex: "outstanding_amount", align: "right", render: formatMoney },
  { title: "Trạng thái", dataIndex: "status" },
];

const paymentColumns: ColumnsType<CustomerPaymentRow> = [
  { title: "Phiếu thu", dataIndex: "code" },
  { title: "Ngày thu", dataIndex: "payment_date", render: formatDate },
  { title: "Số tiền", dataIndex: "amount", align: "right", render: formatMoney },
  { title: "Chưa áp", dataIndex: "unapplied_amount", align: "right", render: formatMoney },
];

export function Customer360Drawer({ customer, open, canWrite, canViewSensitive, onClose, onPayment }: Props) {
  const overdueInvoices = customer?.recent_invoices.filter((invoice) => invoice.outstanding_amount > 0 && invoice.due_date && invoice.due_date < new Date().toISOString().slice(0, 10)) ?? [];
  const unappliedPayments = customer?.recent_payments.filter((payment) => payment.unapplied_amount > 0) ?? [];

  return (
    <Drawer
      width={760}
      open={open}
      onClose={onClose}
      destroyOnHidden
      extra={customer ? (
        <Link href={`/cong-no-khach-hang/${customer.id}`}>
          <Button icon={<ExportOutlined />}>Xem sổ công nợ đầy đủ</Button>
        </Link>
      ) : null}
      title={null}
    >
      {customer ? (
        <div className={styles.stack}>
          <div className={styles.drawerHeader}>
            <div>
              <h2 className={styles.drawerTitle}>{customer.code ?? customer.id}</h2>
              <div className={styles.strong}>{customer.full_name}</div>
              <div className={styles.muted}>{customer.phone ?? "Chưa có số điện thoại"} · {customer.sales_name ?? "Chưa gán sales"}</div>
              <div style={{ marginTop: 8 }}>
                <CustomerStatusTag value={customer.status} />
                {customer.blocked && customer.status !== "BLOCKED" ? <CustomerStatusTag value="BLOCKED" /> : null}
              </div>
            </div>
            {canWrite ? <Button type="primary" icon={<BankOutlined />} onClick={() => onPayment(customer)}>Ghi nhận thu tiền</Button> : null}
          </div>

          <div className={styles.detailGrid}>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Outstanding invoices</div>
              <div className={styles.detailValue}>{canViewSensitive ? formatMoney(customer.invoice_outstanding_amount) : "-"}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Unapplied advance</div>
              <div className={styles.detailValue}>{canViewSensitive ? formatMoney(customer.unapplied_credit_amount) : "-"}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Net receivable</div>
              <div className={styles.detailValue}>{canViewSensitive ? formatMoney(customer.net_receivable_amount) : "-"}</div>
              {customer.net_receivable_amount < 0 ? <div className={styles.creditLabel}>Khách đang có credit balance</div> : null}
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Overdue amount</div>
              <div className={styles.detailValue}>{canViewSensitive ? formatMoney(customer.overdue_amount) : "-"}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Credit limit</div>
              <div className={styles.detailValue}>{canViewSensitive ? formatMoney(customer.credit_limit) : "-"}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Available credit / Payment term</div>
              <div className={styles.detailValue}>{canViewSensitive ? `${formatMoney(customer.available_credit)} · ${customer.payment_term_days_effective} ngày` : "-"}</div>
            </div>
          </div>

          <Tabs
            items={[
              {
                key: "overview",
                label: "Tổng quan",
                children: (
                  <div className={styles.stack}>
                    <div className={styles.section}>
                      <div className={styles.strong}>Hóa đơn quá hạn cần gọi thu</div>
                      <Table rowKey="id" size="small" columns={invoiceColumns} dataSource={overdueInvoices} pagination={false} scroll={{ x: "max-content" }} />
                    </div>
                    <div className={styles.section}>
                      <div className={styles.strong}>Sales Orders gần nhất</div>
                      <Table
                        rowKey="id"
                        size="small"
                        pagination={false}
                        dataSource={customer.recent_sales_orders}
                        columns={[
                          { title: "SO", dataIndex: "code" },
                          { title: "Ngày", dataIndex: "order_date", render: formatDate },
                          { title: "Tổng", dataIndex: "total_amount", align: "right", render: formatMoney },
                          { title: "Trạng thái", dataIndex: "status" },
                        ]}
                      />
                    </div>
                  </div>
                ),
              },
              { key: "invoices", label: "Hóa đơn", children: <Table rowKey="id" size="small" columns={invoiceColumns} dataSource={customer.recent_invoices} pagination={false} scroll={{ x: "max-content" }} /> },
              { key: "payments", label: "Thanh toán", children: <Table rowKey="id" size="small" columns={paymentColumns} dataSource={customer.recent_payments} pagination={false} scroll={{ x: "max-content" }} /> },
              { key: "projects", label: "Công trình", children: <div className={styles.muted}>Backend hiện chưa có bảng/danh sách công trình liên kết khách hàng. Đang dùng địa chỉ khách và địa chỉ giao ở chứng từ làm nguồn hiển thị.</div> },
              { key: "contacts", label: "Contacts/Addresses", children: <div>{customer.phone ?? "Chưa có contact"}<br />{customer.address ?? "Chưa có địa chỉ"}</div> },
              {
                key: "history",
                label: "Lịch sử",
                children: (
                  <Timeline
                    items={customer.timeline.map((item) => ({
                      key: item.id,
                      children: (
                        <div>
                          <div className={styles.strong}>{item.label}</div>
                          <div className={styles.muted}>{formatDate(item.date)} · {item.status}</div>
                        </div>
                      ),
                    }))}
                  />
                ),
              },
            ]}
          />

          <div className={styles.section}>
            <div className={styles.strong}>Unapplied payments</div>
            <Table rowKey="id" size="small" columns={paymentColumns} dataSource={unappliedPayments} pagination={false} scroll={{ x: "max-content" }} />
          </div>
          <div className={styles.section}>
            <div className={styles.strong}>Credit check gần nhất</div>
            <div style={{ marginTop: 8 }}>
              <CreditCheckTag value={customer.recent_credit_checks[0]?.result} />
              <span className={styles.muted}>{customer.recent_credit_checks[0] ? ` ${formatDate(customer.recent_credit_checks[0].checked_at)}` : ""}</span>
            </div>
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}
