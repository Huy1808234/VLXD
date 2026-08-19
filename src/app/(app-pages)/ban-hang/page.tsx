import { Alert } from "antd";
import { getSalesOrderWorkspace } from "@/data/sales-workflow/actions";
import { getUserRBAC, hasPermission } from "@/lib/rbac";
import { SalesOrdersWorkspace } from "./SalesOrdersWorkspace";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SalesWorkflowPage({ searchParams }: PageProps) {
  const rbac = await getUserRBAC();
  const canView = hasPermission(rbac, "SALES", "READ") || hasPermission(rbac, "DELIVERY", "READ") || hasPermission(rbac, "INVENTORY", "READ");

  if (!canView) {
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          showIcon
          title="Không có quyền truy cập"
          description="Bạn cần quyền SALES:READ, DELIVERY:READ hoặc INVENTORY:READ để xem đơn bán hàng."
        />
      </div>
    );
  }

  const result = await getSalesOrderWorkspace(searchParams ? await searchParams : {});

  if ("error" in result) {
    return (
      <SalesOrdersWorkspace
        error={{
          title: result.missingMigration ? "Database chưa chạy migration Sales/Kho" : "Không thể tải dữ liệu Sales Order",
          description: result.error ?? "Không rõ nguyên nhân.",
          missingMigration: Boolean(result.missingMigration),
        }}
        capabilities={{
          canWriteSales: hasPermission(rbac, "SALES", "WRITE"),
          canWriteDelivery: hasPermission(rbac, "DELIVERY", "WRITE") || hasPermission(rbac, "INVENTORY", "WRITE") || hasPermission(rbac, "SALES", "WRITE"),
          canViewPrices: hasPermission(rbac, "SALES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ"),
        }}
      />
    );
  }

  return (
    <SalesOrdersWorkspace
      data={result}
      capabilities={result.capabilities}
    />
  );
}
