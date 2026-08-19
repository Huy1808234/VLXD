import { Alert, Button } from "antd";
import Link from "next/link";
import { getSalesOrderFormOptions } from "@/data/sales-workflow/actions";
import { SalesOrderForm } from "../components/SalesOrderForm";
import styles from "../SalesOrdersWorkspace.module.css";

export default async function CreateSalesOrderPage() {
  const result = await getSalesOrderFormOptions();

  if ("error" in result) {
    return (
      <div className={styles.formPage}>
        <Alert
          type="error"
          showIcon
          title="Không thể mở form tạo đơn"
          description={result.error}
          action={<Link href="/ban-hang"><Button>Quay lại</Button></Link>}
        />
      </div>
    );
  }

  return (
    <div className={styles.formPage}>
      <div className={styles.header}>
        <div>
          <div className={styles.breadcrumb}>Bán hàng & kho / Đơn bán hàng / Tạo mới</div>
          <h1 className={styles.title}>Tạo đơn bán hàng</h1>
          <p className={styles.subtitle}>
            Nhập khách hàng, địa chỉ giao, sản phẩm, UOM, số lượng, giá bán và kiểm tra nhanh tồn khả dụng.
          </p>
        </div>
      </div>
      <SalesOrderForm data={result} />
    </div>
  );
}
