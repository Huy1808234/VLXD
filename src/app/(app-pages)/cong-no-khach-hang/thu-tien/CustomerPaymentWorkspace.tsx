"use client";

import { Alert, Button } from "antd";
import { useRouter } from "next/navigation";
import type { CustomerPaymentWorkspaceData } from "@/data/receivables/actions";
import styles from "../ReceivablesWorkspace.module.css";
import { CustomerPaymentFilters } from "./components/CustomerPaymentFilters";
import { CustomerPaymentPageHeader } from "./components/CustomerPaymentPageHeader";
import { CustomerPaymentSummaryCards } from "./components/CustomerPaymentSummaryCards";
import { CustomerPaymentTable } from "./components/CustomerPaymentTable";

type Props = {
  data?: CustomerPaymentWorkspaceData;
  error?: { title: string; description: string; missingMigration?: boolean };
  capabilities: { canWrite: boolean; canReverse: boolean; canViewSensitive?: boolean };
};

export function CustomerPaymentWorkspace({ data, error, capabilities }: Props) {
  const router = useRouter();

  if (error) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          title={error.title}
          description={
            <div>
              <div>{error.missingMigration ? "Database chưa sẵn sàng cho Customer Payment workspace." : error.description}</div>
              <Button style={{ marginTop: 12 }} onClick={() => router.refresh()}>Retry</Button>
            </div>
          }
        />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className={styles.page}>
      <CustomerPaymentPageHeader canWrite={capabilities.canWrite} />
      <CustomerPaymentSummaryCards summary={data.summary} />
      {data.contractWarnings.length > 0 ? (
        <Alert type="warning" showIcon message="Backend contract còn thiếu cho payment workspace" description={data.contractWarnings.join(" ")} />
      ) : null}
      <div className={styles.surface}>
        <CustomerPaymentFilters data={data} />
        <CustomerPaymentTable data={data} />
      </div>
    </div>
  );
}
