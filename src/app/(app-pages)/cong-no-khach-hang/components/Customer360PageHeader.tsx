"use client";

import { Button } from "antd";
import { UserAddOutlined } from "@ant-design/icons";
import Link from "next/link";
import styles from "../ReceivablesWorkspace.module.css";

export function Customer360PageHeader({ canCreate }: { canCreate: boolean }) {
  return (
    <div className={styles.header}>
      <div>
        <div className={styles.breadcrumb}>Công nợ khách / Customer 360</div>
        <h1 className={styles.title}>Khách hàng & Công nợ</h1>
        <p className={styles.subtitle}>
          Tìm khách nhanh, tách rõ công nợ hóa đơn, tiền ứng trước, công nợ ròng và các khoản cần gọi thu.
        </p>
      </div>
      {canCreate ? (
        <Link href="/cong-no-khach-hang/them-moi">
          <Button type="primary" icon={<UserAddOutlined />}>Thêm khách hàng</Button>
        </Link>
      ) : null}
    </div>
  );
}
