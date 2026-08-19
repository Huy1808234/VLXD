"use client";

import { useMemo, useState } from "react";
import { Alert, Badge, Button, Checkbox, Drawer, Input, InputNumber, Select, Space, Tag } from "antd";
import { FilterOutlined, ReloadOutlined } from "@ant-design/icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { CustomerPaymentWorkspaceData } from "@/data/receivables/actions";
import styles from "../../ReceivablesWorkspace.module.css";
import { allocationStatusOptions } from "./CustomerPaymentFormat";

type Props = {
  data: Pick<CustomerPaymentWorkspaceData, "params" | "customers" | "paymentMethods" | "bankAccounts" | "creators" | "contractWarnings">;
};

const filterKeys = [
  "q",
  "dateFrom",
  "dateTo",
  "paymentMethod",
  "allocationStatus",
  "bankAccountId",
  "fullyAllocated",
  "partiallyAllocated",
  "unapplied",
  "posted",
  "voided",
  "createdBy",
  "customerId",
  "minAmount",
  "maxAmount",
  "hasEvidence",
];

function activeCount(params: CustomerPaymentWorkspaceData["params"]) {
  return filterKeys.filter((key) => Boolean(params[key as keyof typeof params])).length;
}

export function CustomerPaymentFilters({ data }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(data.params.q ?? "");

  const customerOptions = useMemo(() => data.customers.map((customer) => ({
    value: customer.id,
    label: customer.code ? `${customer.code} - ${customer.full_name}` : customer.full_name,
  })), [data.customers]);

  function updateQuery(updates: Record<string, string | undefined>, resetPage = true) {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (resetPage) next.set("page", "1");
    router.push(`${pathname}?${next.toString()}`);
  }

  function clearAll() {
    const next = new URLSearchParams(searchParams.toString());
    filterKeys.forEach((key) => next.delete(key));
    next.set("page", "1");
    setSearchValue("");
    router.push(`${pathname}?${next.toString()}`);
  }

  const chips = [
    data.params.q ? { key: "q", label: `Từ khóa: ${data.params.q}` } : null,
    data.params.dateFrom || data.params.dateTo ? { key: "dateRange", label: "Khoảng ngày thu" } : null,
    data.params.paymentMethod ? { key: "paymentMethod", label: "Phương thức" } : null,
    data.params.allocationStatus ? { key: "allocationStatus", label: "Allocation status" } : null,
    data.params.bankAccountId ? { key: "bankAccountId", label: "Tài khoản nhận" } : null,
    data.params.customerId ? { key: "customerId", label: "Khách hàng" } : null,
    data.params.createdBy ? { key: "createdBy", label: "Người tạo" } : null,
    data.params.minAmount || data.params.maxAmount ? { key: "amountRange", label: "Khoảng tiền" } : null,
    data.params.posted ? { key: "posted", label: "Posted" } : null,
    data.params.voided ? { key: "voided", label: "Voided/reversed" } : null,
    data.params.fullyAllocated ? { key: "fullyAllocated", label: "Fully allocated" } : null,
    data.params.partiallyAllocated ? { key: "partiallyAllocated", label: "Partially allocated" } : null,
    data.params.unapplied ? { key: "unapplied", label: "Unapplied" } : null,
  ].filter((item): item is { key: string; label: string } => Boolean(item));

  function clearChip(key: string) {
    if (key === "dateRange") updateQuery({ dateFrom: undefined, dateTo: undefined });
    else if (key === "amountRange") updateQuery({ minAmount: undefined, maxAmount: undefined });
    else updateQuery({ [key]: undefined });
  }

  const count = activeCount(data.params);

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <Input.Search
            className={styles.search}
            allowClear
            placeholder="Tìm mã payment, khách hàng, invoice, reference, nội dung..."
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            onSearch={(value) => updateQuery({ q: value.trim() || undefined })}
          />
          <Input type="date" value={data.params.dateFrom || ""} style={{ width: 150 }} onChange={(event) => updateQuery({ dateFrom: event.target.value || undefined })} />
          <Input type="date" value={data.params.dateTo || ""} style={{ width: 150 }} onChange={(event) => updateQuery({ dateTo: event.target.value || undefined })} />
          <Select
            allowClear
            placeholder="Phương thức"
            value={data.params.paymentMethod || undefined}
            options={data.paymentMethods}
            style={{ minWidth: 160 }}
            onChange={(value) => updateQuery({ paymentMethod: value })}
          />
          <Select
            allowClear
            placeholder="Allocation"
            value={data.params.allocationStatus || undefined}
            options={allocationStatusOptions}
            style={{ minWidth: 190 }}
            onChange={(value) => updateQuery({ allocationStatus: value })}
          />
          <Select
            allowClear
            disabled={data.bankAccounts.length === 0}
            placeholder="Tài khoản nhận"
            value={data.params.bankAccountId || undefined}
            options={data.bankAccounts}
            style={{ minWidth: 180 }}
            onChange={(value) => updateQuery({ bankAccountId: value })}
          />
        </div>
        <div className={styles.toolbarRight}>
          <Badge count={count} size="small">
            <Button icon={<FilterOutlined />} onClick={() => setDrawerOpen(true)}>Lọc nâng cao</Button>
          </Badge>
          <Button icon={<ReloadOutlined />} onClick={() => router.refresh()}>Làm mới</Button>
          {count > 0 ? <Button onClick={clearAll}>Xóa tất cả</Button> : null}
        </div>
      </div>

      {chips.length > 0 ? (
        <div className={styles.chipBar}>
          {chips.map((chip) => (
            <Tag key={chip.key} closable onClose={(event) => { event.preventDefault(); clearChip(chip.key); }}>
              {chip.label}
            </Tag>
          ))}
        </div>
      ) : null}

      <Drawer title="Lọc nâng cao" width={440} open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <Alert type="info" showIcon message="Evidence filter đang chờ contract backend" description={data.contractWarnings[0]} />
          <Checkbox checked={data.params.fullyAllocated === "1"} onChange={(event) => updateQuery({ fullyAllocated: event.target.checked ? "1" : undefined })}>Fully allocated</Checkbox>
          <Checkbox checked={data.params.partiallyAllocated === "1"} onChange={(event) => updateQuery({ partiallyAllocated: event.target.checked ? "1" : undefined })}>Partially allocated</Checkbox>
          <Checkbox checked={data.params.unapplied === "1"} onChange={(event) => updateQuery({ unapplied: event.target.checked ? "1" : undefined })}>Unapplied advance</Checkbox>
          <Checkbox checked={data.params.posted === "1"} onChange={(event) => updateQuery({ posted: event.target.checked ? "1" : undefined })}>Posted</Checkbox>
          <Checkbox checked={data.params.voided === "1"} onChange={(event) => updateQuery({ voided: event.target.checked ? "1" : undefined })}>Voided/reversed</Checkbox>
          <Checkbox disabled checked={data.params.hasEvidence === "1"}>Có evidence</Checkbox>
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Người tạo"
            value={data.params.createdBy || undefined}
            options={data.creators}
            style={{ width: "100%" }}
            onChange={(value) => updateQuery({ createdBy: value })}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Khách hàng"
            value={data.params.customerId || undefined}
            options={customerOptions}
            style={{ width: "100%" }}
            onChange={(value) => updateQuery({ customerId: value })}
          />
          <Space.Compact style={{ width: "100%" }}>
            <InputNumber
              min={0}
              placeholder="Số tiền từ"
              value={data.params.minAmount ? Number(data.params.minAmount) : null}
              style={{ width: "50%" }}
              onChange={(value) => updateQuery({ minAmount: value == null ? undefined : String(value) })}
            />
            <InputNumber
              min={0}
              placeholder="Đến"
              value={data.params.maxAmount ? Number(data.params.maxAmount) : null}
              style={{ width: "50%" }}
              onChange={(value) => updateQuery({ maxAmount: value == null ? undefined : String(value) })}
            />
          </Space.Compact>
        </Space>
      </Drawer>
    </>
  );
}
