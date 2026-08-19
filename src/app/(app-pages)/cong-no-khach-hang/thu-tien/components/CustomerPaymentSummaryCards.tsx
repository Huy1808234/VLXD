"use client";

import { AuditOutlined, BankOutlined, ClockCircleOutlined, RollbackOutlined, SplitCellsOutlined } from "@ant-design/icons";
import type { CustomerPaymentWorkspaceData } from "@/data/receivables/actions";
import styles from "../../ReceivablesWorkspace.module.css";
import { formatMoney } from "./CustomerPaymentFormat";

type Summary = CustomerPaymentWorkspaceData["summary"];

const cards = [
  { key: "total_received_amount", label: "Tổng thu trong kỳ", hint: "Theo bộ lọc hiện tại", icon: BankOutlined, money: true },
  { key: "total_allocated_amount", label: "Tổng đã phân bổ", hint: "Từ payment_allocations", icon: SplitCellsOutlined, money: true },
  { key: "total_unapplied_amount", label: "Tổng chưa phân bổ", hint: "customer_payments.unapplied_amount", icon: ClockCircleOutlined, money: true },
  { key: "needs_processing_count", label: "Payment cần xử lý", hint: "Còn tiền chưa phân bổ", icon: AuditOutlined, money: false },
  { key: "reversed_count", label: "Payment đã reverse", hint: "status = VOID", icon: RollbackOutlined, money: false },
] as const;

export function CustomerPaymentSummaryCards({ summary }: { summary: Summary }) {
  return (
    <div className={styles.summaryGrid}>
      {cards.map(({ key, label, hint, icon: Icon, money }) => (
        <div className={styles.metricCard} key={key}>
          <span className={styles.metricIcon}><Icon /></span>
          <div>
            <div className={styles.metricLabel}>{label}</div>
            <div className={styles.metricValue}>{money ? formatMoney(summary[key]) : summary[key]}</div>
            <div className={styles.metricHint}>{hint}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
