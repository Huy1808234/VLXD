"use client";

import { useState } from "react";
import { Button, Dropdown, Table } from "antd";
import type { MenuProps, TablePaginationConfig } from "antd";
import type { ColumnsType, SorterResult } from "antd/es/table/interface";
import { EllipsisOutlined, ExportOutlined, RollbackOutlined, SplitCellsOutlined } from "@ant-design/icons";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { CustomerPaymentWorkspaceData, CustomerPaymentWorkspaceRow } from "@/data/receivables/actions";
import styles from "../../ReceivablesWorkspace.module.css";
import { AllocationStatusTag, formatDate, formatMoney, paymentMethodLabel, PaymentStatusTag } from "./CustomerPaymentFormat";
import { CustomerPaymentDetailDrawer } from "./CustomerPaymentDetailDrawer";
import { CustomerPaymentEmptyState } from "./CustomerPaymentEmptyState";

type Props = {
  data: CustomerPaymentWorkspaceData;
};

const filterKeys = ["q", "dateFrom", "dateTo", "paymentMethod", "allocationStatus", "bankAccountId", "fullyAllocated", "partiallyAllocated", "unapplied", "posted", "voided", "createdBy", "customerId", "minAmount", "maxAmount", "hasEvidence"];

function hasFilters(params: CustomerPaymentWorkspaceData["params"]) {
  return filterKeys.some((key) => Boolean(params[key as keyof typeof params]));
}

function MoneyCell({ value }: { value: number }) {
  return <span className={styles.money}>{formatMoney(value)}</span>;
}

export function CustomerPaymentTable({ data }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [selectedPayment, setSelectedPayment] = useState<CustomerPaymentWorkspaceRow | null>(null);

  function updateQuery(updates: Record<string, string | undefined>) {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    router.push(`${pathname}?${next.toString()}`);
  }

  const columns: ColumnsType<CustomerPaymentWorkspaceRow> = [
    {
      title: "Mã payment",
      dataIndex: "code",
      width: 160,
      fixed: "left",
      sorter: true,
      sortOrder: data.params.sort === "code" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: (value: string, payment) => (
        <Link href={`/cong-no-khach-hang/thu-tien/${payment.id}`} className={styles.customerCode} onClick={(event) => event.stopPropagation()}>
          {value}
        </Link>
      ),
    },
    {
      title: "Ngày thu",
      dataIndex: "payment_date",
      width: 130,
      sorter: true,
      sortOrder: data.params.sort === "payment_date" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: formatDate,
    },
    {
      title: "Khách hàng",
      dataIndex: ["customers", "full_name"],
      width: 230,
      sorter: true,
      sortOrder: data.params.sort === "customer_name" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: (_value, payment) => (
        <div className={styles.customerBlock}>
          <span className={styles.strong}>{payment.customers?.full_name ?? "-"}</span>
          <span className={styles.muted}>{payment.customers?.code ?? payment.customer_id.slice(0, 8)}</span>
        </div>
      ),
    },
    { title: "Phương thức", dataIndex: "payment_method", width: 140, sorter: true, render: paymentMethodLabel },
    { title: "Tài khoản nhận", dataIndex: "bank_account_label", width: 160 },
    { title: "Tổng tiền", dataIndex: "amount", align: "right", width: 150, sorter: true, render: (value: number) => <MoneyCell value={value} /> },
    { title: "Đã phân bổ", dataIndex: "allocated_amount", align: "right", width: 150, sorter: true, render: (value: number) => <MoneyCell value={value} /> },
    { title: "Chưa phân bổ", dataIndex: "unapplied_amount", align: "right", width: 150, sorter: true, render: (value: number) => <MoneyCell value={value} /> },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 145,
      sorter: true,
      render: (value: string, payment) => (
        <div className={styles.customerBlock}>
          <PaymentStatusTag value={value} />
          <AllocationStatusTag value={payment.allocation_status} />
        </div>
      ),
    },
    { title: "Reference", dataIndex: "reference_no", width: 160, sorter: true, render: (value: string | null) => value ?? "-" },
    { title: "Người tạo", dataIndex: "created_by_label", width: 150, sorter: true },
    {
      title: "Thao tác",
      width: 88,
      fixed: "right",
      align: "right",
      render: (_, payment) => {
        const items: MenuProps["items"] = [
          {
            key: "open",
            icon: <ExportOutlined />,
            label: <Link href={`/cong-no-khach-hang/thu-tien/${payment.id}`} onClick={(event) => event.stopPropagation()}>Mở trang đầy đủ</Link>,
          },
        ];
        if (data.capabilities.canWrite && payment.status === "POSTED" && payment.unapplied_amount > 0.01) {
          items.push({
            key: "allocate",
            icon: <SplitCellsOutlined />,
            label: <Link href={`/cong-no-khach-hang/thu-tien/ghi-nhan?customerId=${payment.customer_id}`} onClick={(event) => event.stopPropagation()}>Phân bổ phần còn lại</Link>,
          });
        }
        if (data.capabilities.canReverse && payment.status === "POSTED") {
          items.push({ key: "reverse", icon: <RollbackOutlined />, label: "Reverse payment", danger: true, onClick: () => setSelectedPayment(payment) });
        }
        return (
          <Dropdown menu={{ items }} trigger={["click"]}>
            <Button icon={<EllipsisOutlined />} onClick={(event) => event.stopPropagation()} />
          </Dropdown>
        );
      },
    },
  ];

  return (
    <>
      <div className={styles.tableWrap}>
        <Table
          rowKey="id"
          size="middle"
          columns={columns}
          dataSource={data.payments}
          scroll={{ x: 1780 }}
          locale={{ emptyText: <CustomerPaymentEmptyState filtered={hasFilters(data.params)} canWrite={data.capabilities.canWrite} onClear={() => router.push(pathname)} /> }}
          pagination={{
            current: data.page,
            pageSize: data.pageSize,
            total: data.total,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (total) => `${total} phiếu thu`,
          }}
          onChange={(pagination: TablePaginationConfig, _filters, sorter) => {
            const singleSorter = Array.isArray(sorter) ? sorter[0] : sorter as SorterResult<CustomerPaymentWorkspaceRow>;
            const rawField = singleSorter?.field;
            const nextSort = rawField === "customers.full_name" || Array.isArray(rawField) ? "customer_name" : typeof rawField === "string" ? rawField : data.params.sort;
            const nextDirection = singleSorter?.order === "ascend" ? "asc" : "desc";
            updateQuery({
              page: String(pagination.current ?? 1),
              pageSize: String(pagination.pageSize ?? data.pageSize),
              sort: nextSort,
              direction: nextDirection,
            });
          }}
          onRow={(payment) => ({
            onClick: () => setSelectedPayment(payment),
          })}
        />
      </div>
      <CustomerPaymentDetailDrawer
        payment={selectedPayment}
        open={Boolean(selectedPayment)}
        canReverse={data.capabilities.canReverse}
        canWrite={data.capabilities.canWrite}
        contractWarnings={data.contractWarnings}
        onClose={() => setSelectedPayment(null)}
      />
    </>
  );
}
