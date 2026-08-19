"use client";

import { Button, Table, Timeline } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import Link from "next/link";
import type { ColumnsType } from "antd/es/table";
import type { SalesOrderWorkspaceRow } from "@/data/sales-workflow/actions";
import {
  CreditStatusTag,
  DeliveryStatusTag,
  formatDate,
  formatMoney,
  formatQuantity,
  OrderStatusTag,
  ReservationStatusTag,
} from "./SalesOrderStatus";
import styles from "../SalesOrdersWorkspace.module.css";

export function SalesOrderDetailPageView({ order }: { order: SalesOrderWorkspaceRow }) {
  const columns: ColumnsType<SalesOrderWorkspaceRow["sales_order_items"][number]> = [
    { title: "Sản phẩm", render: (_, item) => item.products?.name ?? item.product_id },
    { title: "UOM", render: (_, item) => item.products?.unit ?? "-" },
    { title: "Đặt", dataIndex: "quantity", align: "right", render: formatQuantity },
    { title: "Đã giao", dataIndex: "delivered_qty", align: "right", render: formatQuantity },
    { title: "Còn lại", align: "right", render: (_, item) => formatQuantity(Number(item.quantity ?? 0) - Number(item.delivered_qty ?? 0)) },
    { title: "Đơn giá", dataIndex: "unit_price", align: "right", render: formatMoney },
    { title: "Chiết khấu", dataIndex: "discount_amount", align: "right", render: formatMoney },
    { title: "Thành tiền", dataIndex: "line_amount", align: "right", render: formatMoney },
  ];

  return (
    <div className={styles.formPage}>
      <div className={styles.header}>
        <div>
          <div className={styles.breadcrumb}>Bán hàng & kho / Đơn bán hàng / {order.code}</div>
          <h1 className={styles.title}>{order.code}</h1>
          <p className={styles.subtitle}>{order.customers?.full_name ?? order.customer_id} · {formatDate(order.order_date)}</p>
        </div>
        <Link href="/ban-hang">
          <Button icon={<ArrowLeftOutlined />}>Quay lại danh sách</Button>
        </Link>
      </div>

      <div className={styles.formSurface}>
        <OrderStatusTag value={order.status} />
        <ReservationStatusTag value={order.reservation_status} />
        <DeliveryStatusTag value={order.delivery_status} />
        <CreditStatusTag value={order.credit_check?.result} />
      </div>

      <div className={styles.formSurface}>
        <div className={styles.detailGrid}>
          <div className={styles.detailItem}>
            <div className={styles.detailLabel}>Khách hàng</div>
            <div className={styles.detailValue}>{order.customers?.full_name ?? "-"}</div>
            <div className={styles.muted}>{order.customers?.phone ?? ""}</div>
          </div>
          <div className={styles.detailItem}>
            <div className={styles.detailLabel}>Địa chỉ giao</div>
            <div className={styles.detailValue}>{order.delivery_address ?? "-"}</div>
          </div>
          <div className={styles.detailItem}>
            <div className={styles.detailLabel}>Tổng tiền</div>
            <div className={styles.detailValue}>{formatMoney(order.total_amount)}</div>
            <div className={styles.muted}>VAT {formatMoney(order.vat_amount)}</div>
          </div>
          <div className={styles.detailItem}>
            <div className={styles.detailLabel}>Công nợ</div>
            <div className={styles.detailValue}>{formatMoney(order.credit_check?.current_debt ?? order.credit_profile?.current_debt ?? 0)}</div>
            <div className={styles.muted}>Projected {formatMoney(order.credit_check?.projected_debt ?? 0)}</div>
          </div>
        </div>
      </div>

      <div className={styles.formSurface}>
        <Table rowKey="id" columns={columns} dataSource={order.sales_order_items} pagination={false} scroll={{ x: "max-content" }} />
      </div>

      <div className={styles.formSurface}>
        <Timeline
          items={order.timeline.map((item) => ({
            key: item.id,
            children: (
              <div>
                <div className={styles.strong}>{item.label}</div>
                <div className={styles.muted}>{formatDate(item.date)} · {item.status}</div>
              </div>
            ),
          }))}
        />
      </div>
    </div>
  );
}
