"use client";

import { Button, Drawer, Table, Timeline } from "antd";
import { ExportOutlined } from "@ant-design/icons";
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

type Props = {
  order: SalesOrderWorkspaceRow | null;
  open: boolean;
  canViewPrices: boolean;
  onClose: () => void;
};

export function SalesOrderDetailDrawer({ order, open, canViewPrices, onClose }: Props) {
  const columns: ColumnsType<SalesOrderWorkspaceRow["sales_order_items"][number]> = [
    {
      title: "Sản phẩm",
      render: (_, item) => (
        <div className={styles.customerBlock}>
          <span className={styles.strong}>{item.products?.name ?? item.product_id}</span>
          <span className={styles.muted}>{item.products?.sku ? `SKU ${item.products.sku}` : item.products?.unit ?? "-"}</span>
        </div>
      ),
    },
    { title: "Đặt", dataIndex: "quantity", align: "right", width: 86, render: formatQuantity },
    { title: "Giữ", align: "right", width: 86, render: (_, item) => formatQuantity(item.quantity) },
    { title: "Đã giao", dataIndex: "delivered_qty", align: "right", width: 86, render: formatQuantity },
    {
      title: "Còn lại",
      align: "right",
      width: 86,
      render: (_, item) => formatQuantity(Number(item.quantity ?? 0) - Number(item.delivered_qty ?? 0)),
    },
  ];

  return (
    <Drawer
      title={null}
      width={680}
      open={open}
      onClose={onClose}
      destroyOnHidden
      extra={order ? (
        <Link href={`/ban-hang/${order.id}`}>
          <Button icon={<ExportOutlined />}>Mở trang đầy đủ</Button>
        </Link>
      ) : null}
    >
      {order ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className={styles.drawerHeader}>
            <div>
              <h2 className={styles.drawerTitle}>{order.code}</h2>
              <OrderStatusTag value={order.status} />
              <ReservationStatusTag value={order.reservation_status} />
              <DeliveryStatusTag value={order.delivery_status} />
            </div>
            <div style={{ textAlign: "right" }}>
              <div className={styles.detailLabel}>Tổng tiền</div>
              <div className={styles.detailValue}>{canViewPrices ? formatMoney(order.total_amount) : "-"}</div>
            </div>
          </div>

          <div className={styles.detailGrid}>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Khách hàng</div>
              <div className={styles.detailValue}>{order.customers?.full_name ?? order.customer_id}</div>
              <div className={styles.muted}>{order.customers?.phone ?? "Chưa có số điện thoại"}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Sales phụ trách</div>
              <div className={styles.detailValue}>{order.employees?.full_name ?? "-"}</div>
              <div className={styles.muted}>{order.employees?.employee_code ?? ""}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Hạn mức công nợ</div>
              <div className={styles.detailValue}>{canViewPrices ? formatMoney(order.credit_check?.credit_limit ?? order.credit_profile?.credit_limit ?? 0) : "-"}</div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Current / Projected debt</div>
              <div className={styles.detailValue}>
                {canViewPrices ? `${formatMoney(order.credit_check?.current_debt ?? order.credit_profile?.current_debt ?? 0)} / ${formatMoney(order.credit_check?.projected_debt ?? 0)}` : "-"}
              </div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Credit check</div>
              <div className={styles.detailValue}><CreditStatusTag value={order.credit_check?.result} /></div>
            </div>
            <div className={styles.detailItem}>
              <div className={styles.detailLabel}>Delivery gần nhất</div>
              <div className={styles.detailValue}>{order.latest_delivery?.code ?? "-"}</div>
              <div className={styles.muted}>{order.latest_delivery ? formatDate(order.latest_delivery.delivery_date) : ""}</div>
            </div>
          </div>

          <div className={styles.drawerSection}>
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              columns={columns}
              dataSource={order.sales_order_items}
              scroll={{ x: "max-content" }}
            />
          </div>

          <div className={styles.drawerSection}>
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
      ) : null}
    </Drawer>
  );
}
