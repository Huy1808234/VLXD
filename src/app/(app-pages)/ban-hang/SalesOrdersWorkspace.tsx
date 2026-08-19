import { Alert, Button } from "antd";
import Link from "next/link";
import type { SalesOrderWorkspaceData } from "@/data/sales-workflow/actions";
import { SalesOrderFilters } from "./components/SalesOrderFilters";
import { SalesOrderPageHeader } from "./components/SalesOrderPageHeader";
import { SalesOrderSummaryCards } from "./components/SalesOrderSummaryCards";
import { SalesOrderTable } from "./components/SalesOrderTable";
import styles from "./SalesOrdersWorkspace.module.css";

type Props = {
  data?: SalesOrderWorkspaceData;
  error?: { title: string; description: string; missingMigration?: boolean };
  capabilities: { canWriteSales: boolean; canWriteDelivery: boolean; canViewPrices: boolean };
};

export function SalesOrdersWorkspace({ data, error, capabilities }: Props) {
  if (error) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          title={error.title}
          description={
            <div>
              <div>{error.description}</div>
              {error.missingMigration ? (
                <div style={{ marginTop: 8 }}>
                  Kiểm tra các migration Sales/Kho trước khi tải lại màn hình.
                </div>
              ) : null}
              <Link href="/ban-hang" style={{ display: "inline-block", marginTop: 12 }}>
                <Button>Retry</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className={styles.page}>
      <SalesOrderPageHeader canCreate={capabilities.canWriteSales} />
      <SalesOrderSummaryCards summary={data.summary} />
      <div className={styles.surface}>
        <SalesOrderFilters data={data} />
        <SalesOrderTable data={data} />
      </div>
    </div>
  );
}
