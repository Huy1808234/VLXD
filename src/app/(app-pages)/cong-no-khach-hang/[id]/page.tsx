import { Alert, Button } from "antd";
import Link from "next/link";
import { getCustomer360Detail } from "@/data/receivables/actions";
import { Customer360DetailPageView } from "../components/Customer360DetailPageView";
import styles from "../ReceivablesWorkspace.module.css";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function Customer360DetailPage({ params }: PageProps) {
  const { id } = await params;
  const result = await getCustomer360Detail(id);

  if ("error" in result) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          title="Không thể tải Customer 360"
          description="Không thể tải dữ liệu khách hàng lúc này."
          action={<Link href="/cong-no-khach-hang"><Button>Quay lại</Button></Link>}
        />
      </div>
    );
  }

  return <Customer360DetailPageView data={result} />;
}
