"use client";

import { Tag } from "antd";

const moneyFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

export function formatMoney(value: number | null | undefined) {
  return moneyFormatter.format(Number(value ?? 0));
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("vi-VN").format(new Date(value));
}

export function paymentMethodLabel(value: string | null | undefined) {
  const labels: Record<string, string> = {
    CASH: "Tiền mặt",
    BANK_TRANSFER: "Chuyển khoản",
    CARD: "Thẻ",
    OFFSET: "Cấn trừ",
    OTHER: "Khác",
  };
  return labels[value ?? ""] ?? value ?? "-";
}

const paymentStatus: Record<string, { label: string; color: string }> = {
  POSTED: { label: "Đã ghi nhận", color: "green" },
  VOID: { label: "Đã reverse", color: "red" },
};

const allocationStatus: Record<string, { label: string; color: string }> = {
  FULLY_ALLOCATED: { label: "Đã phân bổ đủ", color: "green" },
  PARTIALLY_ALLOCATED: { label: "Phân bổ một phần", color: "gold" },
  UNAPPLIED: { label: "Chưa phân bổ", color: "blue" },
};

export function PaymentStatusTag({ value }: { value: string | null | undefined }) {
  const option = paymentStatus[value ?? ""] ?? { label: value ?? "Chưa có", color: "default" };
  return <Tag color={option.color}>{option.label}</Tag>;
}

export function AllocationStatusTag({ value }: { value: string | null | undefined }) {
  const option = allocationStatus[value ?? ""] ?? { label: value ?? "Chưa rõ", color: "default" };
  return <Tag color={option.color}>{option.label}</Tag>;
}

export const allocationStatusOptions = Object.entries(allocationStatus).map(([value, item]) => ({ value, label: item.label }));
