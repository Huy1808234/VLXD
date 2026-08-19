import { Alert, Button } from "antd";
import Link from "next/link";
import { getCustomerPaymentDetail } from "@/data/receivables/actions";
import styles from "../../ReceivablesWorkspace.module.css";
import { CustomerPaymentDetailPageView } from "../components/CustomerPaymentDetailPageView";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function CustomerPaymentDetailPage({ params }: PageProps) {
  const { id } = await params;
  const result = await getCustomerPaymentDetail(id);

  if ("error" in result) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          message="Không thể tải chi tiết phiếu thu"
          description={result.error ?? "Không rõ nguyên nhân."}
          action={<Link href="/cong-no-khach-hang/thu-tien"><Button>Quay lại</Button></Link>}
        />
      </div>
    );
  }

  return <CustomerPaymentDetailPageView data={result} />;
}
