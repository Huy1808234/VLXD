"use client";

import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  SendOutlined,
  TruckOutlined,
} from "@ant-design/icons";
import type { SalesOrderWorkspaceData } from "@/data/sales-workflow/actions";
import styles from "../SalesOrdersWorkspace.module.css";

const cards = [
  { key: "DRAFT", label: "Đơn nháp", hint: "Chưa xác nhận", icon: FileTextOutlined },
  { key: "CONFIRMED", label: "Chờ xác nhận", hint: "Đã giữ hàng, chờ giao", icon: ClockCircleOutlined },
  { key: "CONFIRMED", label: "Chờ giao", hint: "Nguồn từ trạng thái CONFIRMED", icon: SendOutlined },
  { key: "PARTIALLY_DELIVERED", label: "Giao một phần", hint: "Còn lượng chưa giao", icon: TruckOutlined },
  { key: "DELIVERED", label: "Hoàn tất", hint: "Đã giao đủ", icon: CheckCircleOutlined },
] as const;

export function SalesOrderSummaryCards({ summary }: { summary: SalesOrderWorkspaceData["summary"] }) {
  return (
    <div className={styles.summaryGrid}>
      {cards.map((card, index) => {
        const Icon = card.icon;
        const value = index === 1 ? summary.DRAFT : summary[card.key];
        const label = index === 1 ? "Chờ xác nhận" : card.label;
        const hint = index === 1 ? "Nguồn từ trạng thái DRAFT" : card.hint;

        return (
          <div className={styles.metricCard} key={`${card.key}-${label}`}>
            <div className={styles.metricIcon}><Icon /></div>
            <div>
              <div className={styles.metricLabel}>{label}</div>
              <div className={styles.metricValue}>{value}</div>
              <div className={styles.metricHint}>{hint}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
