import { Alert, Button } from "antd";
import Link from "next/link";
import { getReceivableCustomerFormOptions } from "@/data/receivables/actions";
import { CustomerCreateForm } from "../components/CustomerCreateForm";
import styles from "../ReceivablesWorkspace.module.css";

export default async function CreateCustomerPage() {
  const result = await getReceivableCustomerFormOptions();

  if ("error" in result) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          title="Không thể mở form khách hàng"
          description="Không thể tải dữ liệu tạo khách hàng lúc này."
          action={<Link href="/cong-no-khach-hang"><Button>Quay lại</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <div className={styles.breadcrumb}>Công nợ khách / Customer 360 / Thêm khách hàng</div>
          <h1 className={styles.title}>Thêm khách hàng</h1>
          <p className={styles.subtitle}>Tạo hồ sơ khách hàng, địa chỉ/công trình, hạn mức và sales phụ trách.</p>
        </div>
      </div>
      <CustomerCreateForm employees={result.employees} />
    </div>
  );
}
