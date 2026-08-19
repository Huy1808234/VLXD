"use client";

import { useMemo, useState, useTransition } from "react";
import { Button, Dropdown, Form, Input, message as antdMessage, Modal, Select, Table } from "antd";
import type { MenuProps, TablePaginationConfig } from "antd";
import type { ColumnsType, SorterResult } from "antd/es/table/interface";
import { CheckCircleOutlined, EllipsisOutlined, ExportOutlined } from "@ant-design/icons";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { confirmSalesOrder } from "@/data/sales-workflow/actions";
import type { SalesOrderWorkspaceData, SalesOrderWorkspaceRow } from "@/data/sales-workflow/actions";
import {
  CreditStatusTag,
  DeliveryStatusTag,
  formatDate,
  formatMoney,
  OrderStatusTag,
  ReservationStatusTag,
} from "./SalesOrderStatus";
import { SalesOrderDetailDrawer } from "./SalesOrderDetailDrawer";
import { SalesOrderEmptyState } from "./SalesOrderEmptyState";
import styles from "../SalesOrdersWorkspace.module.css";

type Props = {
  data: SalesOrderWorkspaceData;
};

type ConfirmFormValues = {
  salesOrderId: string;
  warehouseId: string;
};

function activeCount(params: SalesOrderWorkspaceData["params"]) {
  return ["q", "status", "orderDateFrom", "orderDateTo", "salespersonId", "warehouseId", "expectedDeliveryFrom", "expectedDeliveryTo", "deliveryStatus", "reservationStatus", "creditResult", "customerId", "minAmount", "maxAmount"]
    .filter((key) => Boolean(params[key as keyof typeof params])).length;
}

export function SalesOrderTable({ data }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [selectedOrder, setSelectedOrder] = useState<SalesOrderWorkspaceRow | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<SalesOrderWorkspaceRow | null>(null);
  const [confirmForm] = Form.useForm<ConfirmFormValues>();

  const warehouseOptions = useMemo(() => data.warehouses.map((warehouse) => ({
    value: warehouse.id,
    label: warehouse.name,
  })), [data.warehouses]);

  function updateQuery(updates: Record<string, string | undefined>, resetPage = false) {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (resetPage) next.set("page", "1");
    router.push(`${pathname}?${next.toString()}`);
  }

  function clearFilters() {
    router.push(pathname);
  }

  function openConfirm(order: SalesOrderWorkspaceRow) {
    confirmForm.setFieldsValue({ salesOrderId: order.id, warehouseId: order.reserved_warehouse_id ?? undefined });
    setConfirmTarget(order);
  }

  function submitConfirm(values: ConfirmFormValues) {
    startTransition(async () => {
      const result = await confirmSalesOrder(values);
      if (!result.success) {
        antdMessage.open({ type: "error", content: result.error });
        router.refresh();
        return;
      }
      antdMessage.open({ type: "success", content: "Đã xác nhận đơn và giữ hàng." });
      setConfirmTarget(null);
      confirmForm.resetFields();
      router.refresh();
    });
  }

  const columns: ColumnsType<SalesOrderWorkspaceRow> = [
    {
      title: "Mã đơn",
      dataIndex: "code",
      width: 158,
      fixed: "left",
      sorter: true,
      sortOrder: data.params.sort === "code" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: (value: string, order) => (
        <Link href={`/ban-hang/${order.id}`} className={styles.orderCode} onClick={(event) => event.stopPropagation()}>
          {value}
        </Link>
      ),
    },
    {
      title: "Ngày đặt",
      dataIndex: "order_date",
      width: 118,
      sorter: true,
      sortOrder: data.params.sort === "order_date" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: formatDate,
    },
    {
      title: "Khách hàng",
      width: 230,
      render: (_, order) => (
        <div className={styles.customerBlock}>
          <span className={styles.strong}>{order.customers?.full_name ?? order.customer_id}</span>
          <span className={styles.muted}>{order.customers?.phone ?? order.customers?.code ?? "-"}</span>
        </div>
      ),
    },
    {
      title: "Công trình/địa chỉ giao",
      width: 260,
      render: (_, order) => (
        <div className={styles.addressBlock}>
          <span>{order.delivery_address ?? "-"}</span>
          <span className={styles.muted}>{order.project_id ? `Project ID ${order.project_id}` : "Chưa liên kết công trình"}</span>
        </div>
      ),
    },
    {
      title: "Tổng tiền",
      dataIndex: "total_amount",
      align: "right",
      width: 150,
      sorter: true,
      sortOrder: data.params.sort === "total_amount" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: (value: number) => <span className={styles.money}>{data.capabilities.canViewPrices ? formatMoney(value) : "-"}</span>,
    },
    { title: "Giữ hàng", dataIndex: "reservation_status", width: 150, render: (value: string) => <ReservationStatusTag value={value} /> },
    { title: "Giao hàng", dataIndex: "delivery_status", width: 145, render: (value: string) => <DeliveryStatusTag value={value} /> },
    { title: "Credit", width: 130, render: (_, order) => <CreditStatusTag value={order.credit_check?.result} /> },
    { title: "Sales phụ trách", width: 180, render: (_, order) => order.employees?.full_name ?? "-" },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 132,
      sorter: true,
      sortOrder: data.params.sort === "status" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: (value: string) => <OrderStatusTag value={value} />,
    },
    {
      title: "Thao tác",
      width: 88,
      fixed: "right",
      align: "right",
      render: (_, order) => {
        const items: MenuProps["items"] = [{
          key: "open",
          icon: <ExportOutlined />,
          label: <Link href={`/ban-hang/${order.id}`} onClick={(event) => event.stopPropagation()}>Mở trang đầy đủ</Link>,
        }];

        if (order.status === "DRAFT" && data.capabilities.canWriteSales) {
          items.push({
            key: "confirm",
            icon: <CheckCircleOutlined />,
            label: "Xác nhận & giữ hàng",
            onClick: () => openConfirm(order),
          });
        }

        return (
          <Dropdown menu={{ items }} trigger={["click"]}>
            <Button icon={<EllipsisOutlined />} onClick={(event) => event.stopPropagation()} />
          </Dropdown>
        );
      },
    },
  ];

  const filtered = activeCount(data.params) > 0;

  return (
    <>
      <div className={styles.tableWrap}>
        <Table
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={data.orders}
          scroll={{ x: 1600 }}
          locale={{ emptyText: <SalesOrderEmptyState filtered={filtered} canCreate={data.capabilities.canWriteSales} onClear={clearFilters} /> }}
          pagination={{
            current: data.page,
            pageSize: data.pageSize,
            total: data.total,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (total) => `${total} đơn bán hàng`,
          }}
          onChange={(pagination: TablePaginationConfig, _filters, sorter) => {
            const singleSorter = Array.isArray(sorter) ? sorter[0] : sorter as SorterResult<SalesOrderWorkspaceRow>;
            const nextSort = typeof singleSorter?.field === "string" ? singleSorter.field : data.params.sort;
            const nextDirection = singleSorter?.order === "ascend" ? "asc" : "desc";
            updateQuery({
              page: String(pagination.current ?? 1),
              pageSize: String(pagination.pageSize ?? data.pageSize),
              sort: nextSort,
              direction: nextDirection,
            });
          }}
          onRow={(order) => ({
            onClick: () => setSelectedOrder(order),
          })}
        />
      </div>

      <SalesOrderDetailDrawer
        order={selectedOrder}
        open={Boolean(selectedOrder)}
        canViewPrices={data.capabilities.canViewPrices}
        onClose={() => setSelectedOrder(null)}
      />

      <Modal
        title={`Xác nhận & giữ hàng: ${confirmTarget?.code ?? ""}`}
        open={Boolean(confirmTarget)}
        onCancel={() => setConfirmTarget(null)}
        footer={null}
        forceRender
        destroyOnHidden
      >
        <Form form={confirmForm} layout="vertical" onFinish={submitConfirm}>
          <Form.Item name="salesOrderId" hidden><Input /></Form.Item>
          <Form.Item name="warehouseId" label="Kho giữ hàng" rules={[{ required: true, message: "Chọn kho giữ hàng." }]}>
            <Select showSearch optionFilterProp="label" options={warehouseOptions} />
          </Form.Item>
          <Button type="primary" htmlType="submit" icon={<CheckCircleOutlined />} loading={pending}>
            Xác nhận & giữ hàng
          </Button>
        </Form>
      </Modal>
    </>
  );
}
