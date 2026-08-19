"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Checkbox, DatePicker, Drawer, Input, InputNumber, Select, Space, Tag } from "antd";
import { FilterOutlined, ReloadOutlined } from "@ant-design/icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Customer360WorkspaceData } from "@/data/receivables/actions";
import { agingBucketOptions, customerStatusOptions } from "./Customer360Format";
import styles from "../ReceivablesWorkspace.module.css";

type Props = {
  data: Pick<Customer360WorkspaceData, "params" | "employees">;
};

const filterKeys = [
  "q",
  "hasDebt",
  "overdue",
  "agingBucket",
  "salespersonId",
  "notDue",
  "due1_30",
  "due31_60",
  "due61_90",
  "dueOver90",
  "hasAdvance",
  "overCredit",
  "blocked",
  "status",
  "minNetReceivable",
  "maxNetReceivable",
  "lastActivityFrom",
  "lastActivityTo",
];

function activeCount(params: Customer360WorkspaceData["params"]) {
  return filterKeys.filter((key) => Boolean(params[key as keyof typeof params])).length;
}

export function Customer360Filters({ data }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(data.params.q ?? "");

  const employeeOptions = useMemo(() => data.employees.map((employee) => ({
    value: employee.id,
    label: `${employee.employee_code} - ${employee.full_name}`,
  })), [data.employees]);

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
    data.params.hasDebt ? { key: "hasDebt", label: "Có nợ" } : null,
    data.params.overdue ? { key: "overdue", label: "Quá hạn" } : null,
    data.params.agingBucket ? { key: "agingBucket", label: "Aging bucket" } : null,
    data.params.salespersonId ? { key: "salespersonId", label: "Sales phụ trách" } : null,
    data.params.hasAdvance ? { key: "hasAdvance", label: "Có tiền ứng trước" } : null,
    data.params.overCredit ? { key: "overCredit", label: "Vượt hạn mức" } : null,
    data.params.blocked ? { key: "blocked", label: "Khách bị chặn" } : null,
    data.params.status ? { key: "status", label: "Trạng thái khách" } : null,
    data.params.minNetReceivable || data.params.maxNetReceivable ? { key: "netRange", label: "Khoảng công nợ" } : null,
    data.params.lastActivityFrom || data.params.lastActivityTo ? { key: "lastActivity", label: "Ngày phát sinh gần nhất" } : null,
    data.params.notDue ? { key: "notDue", label: "Chưa đến hạn" } : null,
    data.params.due1_30 ? { key: "due1_30", label: "Quá hạn 1-30" } : null,
    data.params.due31_60 ? { key: "due31_60", label: "Quá hạn 31-60" } : null,
    data.params.due61_90 ? { key: "due61_90", label: "Quá hạn 61-90" } : null,
    data.params.dueOver90 ? { key: "dueOver90", label: "Quá hạn trên 90" } : null,
  ].filter((item): item is { key: string; label: string } => Boolean(item));

  function clearChip(key: string) {
    if (key === "netRange") updateQuery({ minNetReceivable: undefined, maxNetReceivable: undefined });
    else if (key === "lastActivity") updateQuery({ lastActivityFrom: undefined, lastActivityTo: undefined });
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
            placeholder="Tìm mã khách, tên, điện thoại, MST, công trình, mã hóa đơn..."
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            onSearch={(value) => updateQuery({ q: value.trim() || undefined })}
          />
          <Button type={data.params.hasDebt === "1" ? "primary" : "default"} onClick={() => updateQuery({ hasDebt: data.params.hasDebt === "1" ? undefined : "1" })}>Có nợ</Button>
          <Button type={data.params.overdue === "1" ? "primary" : "default"} onClick={() => updateQuery({ overdue: data.params.overdue === "1" ? undefined : "1" })}>Quá hạn</Button>
          <Select
            allowClear
            placeholder="Aging bucket"
            value={data.params.agingBucket || undefined}
            options={agingBucketOptions}
            style={{ minWidth: 190 }}
            onChange={(value) => updateQuery({ agingBucket: value })}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Sales phụ trách"
            value={data.params.salespersonId || undefined}
            options={employeeOptions}
            style={{ minWidth: 210 }}
            onChange={(value) => updateQuery({ salespersonId: value })}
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

      <Drawer title="Lọc nâng cao" width={430} open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <Checkbox checked={data.params.notDue === "1"} onChange={(event) => updateQuery({ notDue: event.target.checked ? "1" : undefined })}>Chưa đến hạn</Checkbox>
          <Checkbox checked={data.params.due1_30 === "1"} onChange={(event) => updateQuery({ due1_30: event.target.checked ? "1" : undefined })}>Quá hạn 1-30 ngày</Checkbox>
          <Checkbox checked={data.params.due31_60 === "1"} onChange={(event) => updateQuery({ due31_60: event.target.checked ? "1" : undefined })}>Quá hạn 31-60 ngày</Checkbox>
          <Checkbox checked={data.params.due61_90 === "1"} onChange={(event) => updateQuery({ due61_90: event.target.checked ? "1" : undefined })}>Quá hạn 61-90 ngày</Checkbox>
          <Checkbox checked={data.params.dueOver90 === "1"} onChange={(event) => updateQuery({ dueOver90: event.target.checked ? "1" : undefined })}>Quá hạn trên 90 ngày</Checkbox>
          <Checkbox checked={data.params.hasAdvance === "1"} onChange={(event) => updateQuery({ hasAdvance: event.target.checked ? "1" : undefined })}>Có tiền ứng trước</Checkbox>
          <Checkbox checked={data.params.overCredit === "1"} onChange={(event) => updateQuery({ overCredit: event.target.checked ? "1" : undefined })}>Vượt hạn mức</Checkbox>
          <Checkbox checked={data.params.blocked === "1"} onChange={(event) => updateQuery({ blocked: event.target.checked ? "1" : undefined })}>Khách bị chặn</Checkbox>
          <Select
            allowClear
            placeholder="Trạng thái khách hàng"
            value={data.params.status || undefined}
            options={customerStatusOptions}
            style={{ width: "100%" }}
            onChange={(value) => updateQuery({ status: value })}
          />
          <Space.Compact style={{ width: "100%" }}>
            <InputNumber
              min={0}
              placeholder="Công nợ từ"
              value={data.params.minNetReceivable ? Number(data.params.minNetReceivable) : null}
              style={{ width: "50%" }}
              onChange={(value) => updateQuery({ minNetReceivable: value == null ? undefined : String(value) })}
            />
            <InputNumber
              min={0}
              placeholder="Đến"
              value={data.params.maxNetReceivable ? Number(data.params.maxNetReceivable) : null}
              style={{ width: "50%" }}
              onChange={(value) => updateQuery({ maxNetReceivable: value == null ? undefined : String(value) })}
            />
          </Space.Compact>
          <DatePicker.RangePicker
            style={{ width: "100%" }}
            placeholder={["Phát sinh từ", "Đến ngày"]}
            onChange={(_, dates) => updateQuery({ lastActivityFrom: dates[0] || undefined, lastActivityTo: dates[1] || undefined })}
          />
          <Button block onClick={clearAll}>Xóa tất cả điều kiện</Button>
        </Space>
      </Drawer>
    </>
  );
}
