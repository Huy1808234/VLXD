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

const customerStatus: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: "Đang hoạt động", color: "green" },
  NEEDS_REVIEW: { label: "Cần rà soát", color: "gold" },
  BLOCKED: { label: "Đang bị chặn", color: "red" },
  INACTIVE: { label: "Ngưng giao dịch", color: "default" },
};

const creditStatus: Record<string, { label: string; color: string }> = {
  PASS: { label: "Đạt", color: "green" },
  WARNING: { label: "Cảnh báo", color: "gold" },
  BLOCKED: { label: "Bị chặn", color: "red" },
  APPROVED_OVERRIDE: { label: "Đã duyệt ngoại lệ", color: "blue" },
};

export function CustomerStatusTag({ value }: { value: string | null | undefined }) {
  if (!value) return <Tag>Chưa có</Tag>;
  const option = customerStatus[value] ?? { label: value, color: "default" };
  return <Tag color={option.color}>{option.label}</Tag>;
}

export function CreditCheckTag({ value }: { value: string | null | undefined }) {
  if (!value) return <Tag>Chưa kiểm tra</Tag>;
  const option = creditStatus[value] ?? { label: value, color: "default" };
  return <Tag color={option.color}>{option.label}</Tag>;
}

export const customerStatusOptions = Object.entries(customerStatus).map(([value, item]) => ({ value, label: item.label }));

export const agingBucketOptions = [
  { value: "not_due", label: "Chưa đến hạn" },
  { value: "due_1_30", label: "Quá hạn 1-30 ngày" },
  { value: "due_31_60", label: "Quá hạn 31-60 ngày" },
  { value: "due_61_90", label: "Quá hạn 61-90 ngày" },
  { value: "due_over_90", label: "Quá hạn trên 90 ngày" },
];
