import { Alert } from "antd";
import { getCustomer360Workspace } from "@/data/receivables/actions";
import { getUserRBAC, hasPermission } from "@/lib/rbac";
import { ReceivablesWorkspace } from "./ReceivablesWorkspace";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ReceivablesPage({ searchParams }: PageProps) {
  const rbac = await getUserRBAC();
  const canView = hasPermission(rbac, "RECEIVABLES", "READ") || hasPermission(rbac, "SALES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ");

  if (!canView) {
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          showIcon
          title="Không có quyền truy cập"
          description="Bạn cần quyền RECEIVABLES:READ, SALES:READ hoặc ACCOUNTING:READ để xem Customer 360."
        />
      </div>
    );
  }

  const result = await getCustomer360Workspace(searchParams ? await searchParams : {});
  const capabilities = {
    canWrite: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
    canCreateCustomer: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "SALES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
    canApprove: hasPermission(rbac, "RECEIVABLES", "APPROVE"),
    canViewSensitive: hasPermission(rbac, "RECEIVABLES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ") || hasPermission(rbac, "SALES", "READ"),
  };

  if ("error" in result) {
    return (
      <ReceivablesWorkspace
        error={{
          title: result.missingMigration ? "Database chưa sẵn sàng cho Customer 360" : "Không thể tải Customer 360",
          description: result.error ?? "Không rõ nguyên nhân.",
          missingMigration: Boolean(result.missingMigration),
        }}
        capabilities={capabilities}
      />
    );
  }

  return <ReceivablesWorkspace data={result} capabilities={result.capabilities} />;
}
