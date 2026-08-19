import { Tag } from "antd";

export const moneyFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

export const quantityFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 3,
});

export function formatMoney(value: number | null | undefined) {
  return moneyFormatter.format(Number(value ?? 0));
}

export function formatQuantity(value: number | null | undefined) {
  return quantityFormatter.format(Number(value ?? 0));
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("vi-VN").format(new Date(value));
}

const orderStatus: Record<string, { label: string; color: string }> = {
  DRAFT: { label: "Nháp", color: "default" },
  CONFIRMED: { label: "Chờ giao", color: "blue" },
  PARTIALLY_DELIVERED: { label: "Giao một phần", color: "gold" },
  DELIVERED: { label: "Hoàn tất", color: "green" },
  CANCELLED: { label: "Đã hủy", color: "red" },
};

const reservationStatus: Record<string, { label: string; color: string }> = {
  NOT_RESERVED: { label: "Chưa giữ hàng", color: "default" },
  RESERVED: { label: "Đã giữ hàng", color: "blue" },
  PARTIALLY_FULFILLED: { label: "Đã giao một phần", color: "gold" },
  FULFILLED: { label: "Đã xuất đủ", color: "green" },
};

const deliveryStatus: Record<string, { label: string; color: string }> = {
  NOT_DELIVERED: { label: "Chưa giao", color: "default" },
  PARTIALLY_DELIVERED: { label: "Giao một phần", color: "gold" },
  DELIVERED: { label: "Giao đủ", color: "green" },
};

const creditStatus: Record<string, { label: string; color: string }> = {
  PASS: { label: "Đạt", color: "green" },
  WARNING: { label: "Vượt hạn mức", color: "gold" },
  BLOCKED: { label: "Bị chặn", color: "red" },
  APPROVED_OVERRIDE: { label: "Đã duyệt ngoại lệ", color: "blue" },
};

function StatusTag({ value, map }: { value: string | null | undefined; map: Record<string, { label: string; color: string }> }) {
  if (!value) return <Tag>Chưa có</Tag>;
  const option = map[value] ?? { label: value, color: "default" };
  return <Tag color={option.color}>{option.label}</Tag>;
}

export function OrderStatusTag({ value }: { value: string | null | undefined }) {
  return <StatusTag value={value} map={orderStatus} />;
}

export function ReservationStatusTag({ value }: { value: string | null | undefined }) {
  return <StatusTag value={value} map={reservationStatus} />;
}

export function DeliveryStatusTag({ value }: { value: string | null | undefined }) {
  return <StatusTag value={value} map={deliveryStatus} />;
}

export function CreditStatusTag({ value }: { value: string | null | undefined }) {
  return <StatusTag value={value} map={creditStatus} />;
}

export const orderStatusOptions = Object.entries(orderStatus).map(([value, item]) => ({ value, label: item.label }));
export const reservationStatusOptions = Object.entries(reservationStatus).map(([value, item]) => ({ value, label: item.label }));
export const deliveryStatusOptions = Object.entries(deliveryStatus).map(([value, item]) => ({ value, label: item.label }));
export const creditStatusOptions = Object.entries(creditStatus).map(([value, item]) => ({ value, label: item.label }));
