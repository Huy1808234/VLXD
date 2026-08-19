"use client";

import { useState } from "react";
import { Button, Dropdown, Table, Tag } from "antd";
import type { MenuProps, TablePaginationConfig } from "antd";
import type { ColumnsType, SorterResult } from "antd/es/table/interface";
import { BankOutlined, EllipsisOutlined, ExportOutlined, SafetyCertificateOutlined, TeamOutlined } from "@ant-design/icons";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Customer360Row, Customer360WorkspaceData } from "@/data/receivables/actions";
import { CustomerStatusTag, formatMoney } from "./Customer360Format";
import { Customer360Drawer } from "./Customer360Drawer";
import { Customer360EmptyState } from "./Customer360EmptyState";
import styles from "../ReceivablesWorkspace.module.css";

type Props = {
  data: Customer360WorkspaceData;
  onPayment: (customer?: Customer360Row) => void;
  onCredit: (customer: Customer360Row) => void;
  onAssign: (customer: Customer360Row) => void;
};

const filterKeys = ["q", "hasDebt", "overdue", "agingBucket", "salespersonId", "notDue", "due1_30", "due31_60", "due61_90", "dueOver90", "hasAdvance", "overCredit", "blocked", "status", "minNetReceivable", "maxNetReceivable", "lastActivityFrom", "lastActivityTo"];

function hasFilters(params: Customer360WorkspaceData["params"]) {
  return filterKeys.some((key) => Boolean(params[key as keyof typeof params]));
}

function MoneyCell({ value, sensitive = true }: { value: number; sensitive?: boolean }) {
  if (!sensitive) return <span className={styles.money}>-</span>;
  return (
    <span className={styles.money}>
      {formatMoney(value)}
      {value < 0 ? <span className={styles.creditLabel}>Credit balance</span> : null}
    </span>
  );
}

export function Customer360Table({ data, onPayment, onCredit, onAssign }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [selectedCustomer, setSelectedCustomer] = useState<Customer360Row | null>(null);

  function updateQuery(updates: Record<string, string | undefined>) {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    router.push(`${pathname}?${next.toString()}`);
  }

  function clearFilters() {
    router.push(pathname);
  }

  const columns: ColumnsType<Customer360Row> = [
    {
      title: "Mã khách",
      dataIndex: "code",
      width: 140,
      fixed: "left",
      sorter: true,
      sortOrder: data.params.sort === "code" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: (value: string | null, customer) => (
        <Link href={`/cong-no-khach-hang/${customer.id}`} className={styles.customerCode} onClick={(event) => event.stopPropagation()}>
          {value ?? customer.id.slice(0, 8)}
        </Link>
      ),
    },
    {
      title: "Khách hàng",
      dataIndex: "full_name",
      width: 250,
      sorter: true,
      sortOrder: data.params.sort === "full_name" ? (data.params.direction === "asc" ? "ascend" : "descend") : null,
      render: (value: string, customer) => (
        <div className={styles.customerBlock}>
          <span className={styles.strong}>{value}</span>
          <span className={styles.muted}>{customer.tax_code ? `MST ${customer.tax_code}` : customer.address ?? "-"}</span>
        </div>
      ),
    },
    { title: "Điện thoại", dataIndex: "phone", width: 140, render: (value: string | null) => value ?? "-" },
    { title: "Sales phụ trách", dataIndex: "sales_name", width: 180, render: (value: string | null) => value ?? "-" },
    {
      title: "Outstanding invoices",
      dataIndex: "invoice_outstanding_amount",
      align: "right",
      width: 170,
      sorter: true,
      render: (value: number) => <MoneyCell value={value} sensitive={data.capabilities.canViewSensitive} />,
    },
    {
      title: "Advance balance",
      dataIndex: "unapplied_credit_amount",
      align: "right",
      width: 160,
      sorter: true,
      render: (value: number) => <MoneyCell value={value} sensitive={data.capabilities.canViewSensitive} />,
    },
    {
      title: "Net receivable",
      dataIndex: "net_receivable_amount",
      align: "right",
      width: 160,
      sorter: true,
      render: (value: number) => <MoneyCell value={value} sensitive={data.capabilities.canViewSensitive} />,
    },
    {
      title: "Overdue amount",
      dataIndex: "overdue_amount",
      align: "right",
      width: 160,
      sorter: true,
      render: (value: number) => <MoneyCell value={value} sensitive={data.capabilities.canViewSensitive} />,
    },
    {
      title: "Hạn mức",
      dataIndex: "credit_limit",
      align: "right",
      width: 150,
      sorter: true,
      render: (value: number) => <MoneyCell value={value} sensitive={data.capabilities.canViewSensitive} />,
    },
    {
      title: "Trạng thái",
      dataIndex: "status",
      width: 150,
      sorter: true,
      render: (value: string, customer) => (
        <>
          <CustomerStatusTag value={value} />
          {customer.credit_limit > 0 && customer.net_receivable_amount > customer.credit_limit ? <Tag color="red">Vượt hạn mức</Tag> : null}
        </>
      ),
    },
    {
      title: "Thao tác",
      width: 88,
      fixed: "right",
      align: "right",
      render: (_, customer) => {
        const items: MenuProps["items"] = [{
          key: "open",
          icon: <ExportOutlined />,
          label: <Link href={`/cong-no-khach-hang/${customer.id}`} onClick={(event) => event.stopPropagation()}>Xem sổ đầy đủ</Link>,
        }];
        if (data.capabilities.canWrite) {
          items.push({ key: "payment", icon: <BankOutlined />, label: "Ghi nhận thu tiền", onClick: () => onPayment(customer) });
        }
        if (data.capabilities.canApprove) {
          items.push({ key: "assign", icon: <TeamOutlined />, label: "Gán Sales phụ trách", onClick: () => onAssign(customer) });
          items.push({ key: "credit", icon: <SafetyCertificateOutlined />, label: "Cập nhật hạn mức", onClick: () => onCredit(customer) });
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
          dataSource={data.customers}
          scroll={{ x: 1700 }}
          locale={{ emptyText: <Customer360EmptyState filtered={hasFilters(data.params)} canCreate={data.capabilities.canCreateCustomer} onClear={clearFilters} /> }}
          pagination={{
            current: data.page,
            pageSize: data.pageSize,
            total: data.total,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (total) => `${total} khách hàng`,
          }}
          onChange={(pagination: TablePaginationConfig, _filters, sorter) => {
            const singleSorter = Array.isArray(sorter) ? sorter[0] : sorter as SorterResult<Customer360Row>;
            const nextSort = typeof singleSorter?.field === "string" ? singleSorter.field : data.params.sort;
            const nextDirection = singleSorter?.order === "descend" ? "desc" : "asc";
            updateQuery({
              page: String(pagination.current ?? 1),
              pageSize: String(pagination.pageSize ?? data.pageSize),
              sort: nextSort,
              direction: nextDirection,
            });
          }}
          onRow={(customer) => ({
            onClick: () => setSelectedCustomer(customer),
          })}
        />
      </div>
      <Customer360Drawer
        customer={selectedCustomer}
        open={Boolean(selectedCustomer)}
        canWrite={data.capabilities.canWrite}
        canViewSensitive={data.capabilities.canViewSensitive}
        onClose={() => setSelectedCustomer(null)}
        onPayment={onPayment}
      />
    </>
  );
}
