import { getVatControlOverview } from "@/data/vat/actions";
import { getUserRBAC, hasPermission } from "@/lib/rbac";
import { VatControlWorkspace } from "./VatControlWorkspace";

export default async function VatControlPage() {
  const rbac = await getUserRBAC();
  const canViewVat = hasPermission(rbac, "VAT", "READ") || hasPermission(rbac, "ACCOUNTING", "READ");

  if (!canViewVat) {
    return (
      <div style={{ padding: 24 }}>
        <div style={{ border: "1px solid #fecdca", borderRadius: 8, padding: 16, background: "#fff4f3" }}>
          <strong>Không có quyền truy cập</strong>
          <p style={{ margin: "8px 0 0" }}>
            Bạn cần quyền VAT:READ hoặc ACCOUNTING:READ để xem phân hệ kiểm soát hóa đơn VAT.
          </p>
        </div>
      </div>
    );
  }

  const result = await getVatControlOverview();
  if ("error" in result) {
    return (
      <VatControlWorkspace
        error={{
          title: result.missingMigration ? "Database chưa chạy migration VAT" : "Không thể tải dữ liệu kiểm soát VAT",
          description: result.error ?? "Không rõ nguyên nhân.",
          missingMigration: Boolean(result.missingMigration),
        }}
        capabilities={{
          canWrite: hasPermission(rbac, "VAT", "WRITE"),
          canApprove: hasPermission(rbac, "VAT", "APPROVE"),
        }}
      />
    );
  }

  return (
    <VatControlWorkspace
      data={result}
      capabilities={{
        canWrite: hasPermission(rbac, "VAT", "WRITE"),
        canApprove: hasPermission(rbac, "VAT", "APPROVE"),
      }}
    />
  );
}
