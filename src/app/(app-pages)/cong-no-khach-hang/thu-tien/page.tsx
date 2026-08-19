import { Alert } from "antd";
import { getCustomerPaymentWorkspace } from "@/data/receivables/actions";
import { getUserRBAC, hasPermission } from "@/lib/rbac";
import { CustomerPaymentWorkspace } from "./CustomerPaymentWorkspace";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CustomerPaymentsPage({ searchParams }: PageProps) {
  const rbac = await getUserRBAC();
  const canView = hasPermission(rbac, "RECEIVABLES", "READ") || hasPermission(rbac, "SALES", "READ") || hasPermission(rbac, "ACCOUNTING", "READ");

  if (!canView) {
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          showIcon
          title="Không có quyền truy cập"
          description="Bạn cần quyền RECEIVABLES:READ, SALES:READ hoặc ACCOUNTING:READ để xem Thu tiền khách."
        />
      </div>
    );
  }

  const result = await getCustomerPaymentWorkspace(searchParams ? await searchParams : {});
  const capabilities = {
    canWrite: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
    canReverse: hasPermission(rbac, "RECEIVABLES", "WRITE") || hasPermission(rbac, "ACCOUNTING", "WRITE"),
    canViewSensitive: canView,
  };

  if ("error" in result) {
    return (
      <CustomerPaymentWorkspace
        error={{
          title: result.missingMigration ? "Database chưa sẵn sàng cho Thu tiền khách" : "Không thể tải Thu tiền khách",
          description: result.error ?? "Không rõ nguyên nhân.",
          missingMigration: Boolean(result.missingMigration),
        }}
        capabilities={capabilities}
      />
    );
  }

  return <CustomerPaymentWorkspace data={result} capabilities={result.capabilities} />;
}
