import { Alert } from 'antd';
import { getProcurementOverview } from '../../../data/procurement/actions';
import { getUserRBAC, hasPermission } from '../../../lib/rbac';
import { ProcurementWorkspace } from './ProcurementWorkspace';

export default async function ProcurementPage() {
  const rbac = await getUserRBAC();
  const canViewProcurement = hasPermission(rbac, 'PROCUREMENT') || hasPermission(rbac, 'RECEIVING')
  if (!canViewProcurement) {
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          showIcon
          title="Không có quyền truy cập"
          description="Bạn cần quyền PROCUREMENT:READ hoặc RECEIVING:READ để xem phân hệ Mua hàng, nhập kho và công nợ nhà cung cấp."
        />
      </div>
    );
  }

  const result = await getProcurementOverview();
  if ('error' in result) {
    const errorMessage = result.error ?? 'Không rõ nguyên nhân.'
    const isMissingMigration = errorMessage.includes('schema cache') || errorMessage.includes('Could not find the table')
    return (
      <div style={{ padding: 24 }}>
        <Alert
          type="error"
          showIcon
          title={isMissingMigration ? 'Database chưa chạy migration mua hàng' : 'Không thể tải dữ liệu mua hàng'}
          description={
            <div>
              <div>{errorMessage}</div>
              {isMissingMigration ? (
                <div style={{ marginTop: 8 }}>
                  Bảng nghiệp vụ chưa tồn tại trên Supabase. Hãy chạy các migration trong <code>supabase/migrations</code>, đặc biệt file procurement, rồi reload schema cache hoặc khởi động lại dev server.
                </div>
              ) : null}
            </div>
          }
        />
      </div>
    );
  }

  return (
    <ProcurementWorkspace
      data={result}
      capabilities={{
        canCreatePurchases: hasPermission(rbac, 'PROCUREMENT', 'WRITE'),
        canReceiveGoods: hasPermission(rbac, 'RECEIVING', 'WRITE') || hasPermission(rbac, 'PROCUREMENT', 'WRITE'),
        canViewFinancials: hasPermission(rbac, 'PROCUREMENT', 'READ') || hasPermission(rbac, 'ACCOUNTING', 'READ'),
        canPaySuppliers: hasPermission(rbac, 'PROCUREMENT', 'WRITE') || hasPermission(rbac, 'ACCOUNTING', 'WRITE'),
      }}
    />
  );
}
