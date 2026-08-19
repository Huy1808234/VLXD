import { Alert, Button } from "antd";
import Link from "next/link";
import { getSalesOrderDetail } from "@/data/sales-workflow/actions";
import { SalesOrderDetailPageView } from "../components/SalesOrderDetailPageView";
import styles from "../SalesOrdersWorkspace.module.css";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function SalesOrderDetailPage({ params }: PageProps) {
  const { id } = await params;
  const result = await getSalesOrderDetail(id);

  if ("error" in result) {
    return (
      <div className={styles.formPage}>
        <Alert
          type="error"
          showIcon
          title="Không thể tải Sales Order"
          description={result.error}
          action={<Link href="/ban-hang"><Button>Quay lại</Button></Link>}
        />
      </div>
    );
  }

  return <SalesOrderDetailPageView order={result.order} />;
}
