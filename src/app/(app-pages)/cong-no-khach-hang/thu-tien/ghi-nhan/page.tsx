import { Alert, Button } from "antd";
import Link from "next/link";
import { getReceivablePaymentFormOptions } from "@/data/receivables/actions";
import { CustomerPaymentForm } from "../../components/CustomerPaymentForm";
import styles from "../../ReceivablesWorkspace.module.css";

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CustomerPaymentCreatePage({ searchParams }: PageProps) {
  const params = searchParams ? await searchParams : {};
  const customerId = Array.isArray(params.customerId) ? params.customerId[0] : params.customerId;
  const result = await getReceivablePaymentFormOptions();

  if ("error" in result) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          message="Không thể mở form thu tiền"
          description={result.error ?? "Không thể tải danh sách khách hàng lúc này."}
          action={<Link href="/cong-no-khach-hang/thu-tien"><Button>Quay lại</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <div className={styles.breadcrumb}>Công nợ khách / Thu tiền khách / Ghi nhận</div>
          <h1 className={styles.title}>Ghi nhận thu tiền khách</h1>
          <p className={styles.subtitle}>Nhập khoản thu, xem preview FIFO allocation và phần ứng trước trước khi submit vào backend transaction.</p>
        </div>
      </div>
      <CustomerPaymentForm
        customers={result.customers}
        openInvoices={result.openInvoices}
        paymentMethods={result.paymentMethods}
        contractWarnings={result.contractWarnings}
        customerId={customerId}
      />
    </div>
  );
}
