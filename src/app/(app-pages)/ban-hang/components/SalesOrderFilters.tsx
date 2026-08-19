"use client";

import { useMemo, useState } from "react";
import { Badge, Button, DatePicker, Drawer, Input, InputNumber, Select, Space, Tag } from "antd";
import { FilterOutlined, ReloadOutlined } from "@ant-design/icons";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { SalesOrderWorkspaceData } from "@/data/sales-workflow/actions";
import {
  creditStatusOptions,
  deliveryStatusOptions,
  orderStatusOptions,
  reservationStatusOptions,
} from "./SalesOrderStatus";
import styles from "../SalesOrdersWorkspace.module.css";

type Props = {
  data: Pick<SalesOrderWorkspaceData, "params" | "customers" | "employees" | "warehouses">;
};

const quickFilterKeys = ["status", "orderDateFrom", "orderDateTo", "salespersonId", "warehouseId"];
const advancedKeys = [
  "expectedDeliveryFrom",
  "expectedDeliveryTo",
  "deliveryStatus",
  "reservationStatus",
  "creditResult",
  "customerId",
  "minAmount",
  "maxAmount",
];

function useQueryUpdater() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (updates: Record<string, string | undefined>, resetPage = true) => {
    const next = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (resetPage) next.set("page", "1");
    router.push(`${pathname}?${next.toString()}`);
  };
}

function activeCount(params: SalesOrderWorkspaceData["params"]) {
  return [...quickFilterKeys, ...advancedKeys, "q"].filter((key) => Boolean(params[key as keyof typeof params])).length;
}

export function SalesOrderFilters({ data }: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(data.params.q ?? "");
  const updateQuery = useQueryUpdater();
  const count = activeCount(data.params);

  const customerOptions = useMemo(() => data.customers.map((customer) => ({
    value: customer.id,
    label: customer.code ? `${customer.code} - ${customer.full_name}` : customer.full_name,
  })), [data.customers]);

  const employeeOptions = useMemo(() => data.employees.map((employee) => ({
    value: employee.id,
    label: employee.employee_code ? `${employee.employee_code} - ${employee.full_name}` : employee.full_name,
  })), [data.employees]);

  const warehouseOptions = useMemo(() => data.warehouses.map((warehouse) => ({
    value: warehouse.id,
    label: warehouse.name,
  })), [data.warehouses]);

  const chips = [
    data.params.q ? { key: "q", label: `Từ khóa: ${data.params.q}` } : null,
    data.params.status ? { key: "status", label: "Trạng thái đơn" } : null,
    data.params.orderDateFrom || data.params.orderDateTo ? { key: "orderDate", label: "Ngày đặt hàng" } : null,
    data.params.salespersonId ? { key: "salespersonId", label: "Sales phụ trách" } : null,
    data.params.warehouseId ? { key: "warehouseId", label: "Kho" } : null,
    data.params.expectedDeliveryFrom || data.params.expectedDeliveryTo ? { key: "expectedDelivery", label: "Ngày giao dự kiến" } : null,
    data.params.deliveryStatus ? { key: "deliveryStatus", label: "Tình trạng giao" } : null,
    data.params.reservationStatus ? { key: "reservationStatus", label: "Giữ hàng" } : null,
    data.params.creditResult ? { key: "creditResult", label: "Credit check" } : null,
    data.params.customerId ? { key: "customerId", label: "Khách hàng" } : null,
    data.params.minAmount || data.params.maxAmount ? { key: "amount", label: "Giá trị đơn" } : null,
  ].filter((item): item is { key: string; label: string } => Boolean(item));

  function clearKeys(keys: string[]) {
    updateQuery(Object.fromEntries(keys.map((key) => [key, undefined])));
  }

  function clearAll() {
    clearKeys([...quickFilterKeys, ...advancedKeys, "q"]);
    setSearchValue("");
  }

  return (
    <>
      <div className={styles.toolbar}>
        <div className={styles.toolbarLeft}>
          <Input.Search
            className={styles.search}
            allowClear
            placeholder="Tìm mã đơn, khách hàng, điện thoại, công trình, SKU..."
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            onSearch={(value) => updateQuery({ q: value.trim() || undefined })}
          />
          <Select
            allowClear
            mode="multiple"
            maxTagCount="responsive"
            placeholder="Trạng thái"
            value={data.params.status ? data.params.status.split(",") : undefined}
            options={orderStatusOptions}
            style={{ minWidth: 180 }}
            onChange={(value) => updateQuery({ status: value.join(",") || undefined })}
          />
          <DatePicker.RangePicker
            placeholder={["Từ ngày đặt", "Đến ngày đặt"]}
            onChange={(_, dateStrings) => updateQuery({ orderDateFrom: dateStrings[0] || undefined, orderDateTo: dateStrings[1] || undefined })}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Sales phụ trách"
            value={data.params.salespersonId || undefined}
            options={employeeOptions}
            style={{ minWidth: 200 }}
            onChange={(value) => updateQuery({ salespersonId: value })}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Kho"
            value={data.params.warehouseId || undefined}
            options={warehouseOptions}
            style={{ minWidth: 180 }}
            onChange={(value) => updateQuery({ warehouseId: value })}
          />
        </div>
        <div className={styles.toolbarRight}>
          <Badge count={count} size="small">
            <Button icon={<FilterOutlined />} onClick={() => setDrawerOpen(true)}>Lọc nâng cao</Button>
          </Badge>
          <Button icon={<ReloadOutlined />} onClick={() => updateQuery({})}>Làm mới</Button>
          {count > 0 ? <Button onClick={clearAll}>Xóa tất cả</Button> : null}
        </div>
      </div>

      {chips.length > 0 ? (
        <div className={styles.chipBar}>
          {chips.map((chip) => (
            <Tag
              closable
              key={chip.key}
              onClose={(event) => {
                event.preventDefault();
                if (chip.key === "orderDate") clearKeys(["orderDateFrom", "orderDateTo"]);
                else if (chip.key === "expectedDelivery") clearKeys(["expectedDeliveryFrom", "expectedDeliveryTo"]);
                else if (chip.key === "amount") clearKeys(["minAmount", "maxAmount"]);
                else clearKeys([chip.key]);
              }}
            >
              {chip.label}
            </Tag>
          ))}
        </div>
      ) : null}

      <Drawer title="Lọc nâng cao" width={420} open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <DatePicker.RangePicker
            style={{ width: "100%" }}
            placeholder={["Từ ngày giao", "Đến ngày giao"]}
            onChange={(_, dateStrings) => updateQuery({ expectedDeliveryFrom: dateStrings[0] || undefined, expectedDeliveryTo: dateStrings[1] || undefined })}
          />
          <Select
            allowClear
            placeholder="Tình trạng giao hàng"
            value={data.params.deliveryStatus || undefined}
            options={deliveryStatusOptions}
            style={{ width: "100%" }}
            onChange={(value) => updateQuery({ deliveryStatus: value })}
          />
          <Select
            allowClear
            placeholder="Tình trạng giữ hàng"
            value={data.params.reservationStatus || undefined}
            options={reservationStatusOptions}
            style={{ width: "100%" }}
            onChange={(value) => updateQuery({ reservationStatus: value })}
          />
          <Select
            allowClear
            mode="multiple"
            placeholder="Credit check result"
            value={data.params.creditResult ? data.params.creditResult.split(",") : undefined}
            options={creditStatusOptions}
            style={{ width: "100%" }}
            onChange={(value) => updateQuery({ creditResult: value.join(",") || undefined })}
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
          <Input disabled placeholder="Công trình: backend hiện chỉ có project_id, chưa có nguồn tên công trình" />
          <Space.Compact style={{ width: "100%" }}>
            <InputNumber
              min={0}
              placeholder="Giá trị từ"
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
          <Button block onClick={clearAll}>Xóa tất cả điều kiện</Button>
        </Space>
      </Drawer>
    </>
  );
}
