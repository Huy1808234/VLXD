"use client";

import { Button } from "antd";
import { PlusOutlined } from "@ant-design/icons";
import Link from "next/link";
import styles from "../SalesOrdersWorkspace.module.css";

export function SalesOrderPageHeader({ canCreate }: { canCreate: boolean }) {
  return (
    <div className={styles.header}>
      <div>
        <div className={styles.breadcrumb}>Bán hàng & kho / Đơn bán hàng</div>
        <h1 className={styles.title}>Đơn bán hàng</h1>
        <p className={styles.subtitle}>
          Theo dõi Sales Order từ nháp, xác nhận giữ hàng đến giao hàng và đối soát công nợ.
        </p>
      </div>
      {canCreate ? (
        <Link href="/ban-hang/tao-moi">
          <Button type="primary" icon={<PlusOutlined />}>Tạo đơn bán hàng</Button>
        </Link>
      ) : null}
    </div>
  );
}
