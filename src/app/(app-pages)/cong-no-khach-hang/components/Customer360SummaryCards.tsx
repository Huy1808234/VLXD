"use client";

import {
  BankOutlined,
  DollarOutlined,
  ExclamationCircleOutlined,
  FileTextOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import type { Customer360WorkspaceData } from "@/data/receivables/actions";
import { formatMoney } from "./Customer360Format";
import styles from "../ReceivablesWorkspace.module.css";

const cards = [
  { key: "invoice_outstanding_amount", label: "Tổng phải thu theo hóa đơn", hint: "Outstanding invoices", icon: FileTextOutlined },
  { key: "unapplied_credit_amount", label: "Tổng tiền khách ứng trước", hint: "Unapplied advance", icon: BankOutlined },
  { key: "net_receivable_amount", label: "Công nợ ròng", hint: "Outstanding invoices - advance", icon: DollarOutlined },
  { key: "overdue_amount", label: "Công nợ quá hạn", hint: "Tổng các bucket quá hạn", icon: ExclamationCircleOutlined },
  { key: "over_credit_count", label: "Khách vượt hạn mức", hint: "Net receivable > credit limit", icon: SafetyCertificateOutlined },
] as const;

export function Customer360SummaryCards({ summary }: { summary: Customer360WorkspaceData["summary"] }) {
  return (
    <div className={styles.summaryGrid}>
      {cards.map((card) => {
        const Icon = card.icon;
        const value = summary[card.key];
        return (
          <div className={styles.metricCard} key={card.key}>
            <div className={styles.metricIcon}><Icon /></div>
            <div>
              <div className={styles.metricLabel}>{card.label}</div>
              <div className={styles.metricValue}>{card.key === "over_credit_count" ? value : formatMoney(value)}</div>
              <div className={styles.metricHint}>{card.hint}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
