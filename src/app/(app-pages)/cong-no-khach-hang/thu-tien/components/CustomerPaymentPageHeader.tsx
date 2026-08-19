"use client";

import { Button } from "antd";
import { BankOutlined } from "@ant-design/icons";
import Link from "next/link";
import styles from "../../ReceivablesWorkspace.module.css";

export function CustomerPaymentPageHeader({ canWrite }: { canWrite: boolean }) {
  return (
    <div className={styles.header}>
      <div>
        <div className={styles.breadcrumb}>Công nợ khách / Thu tiền khách</div>
        <h1 className={styles.title}>Thu tiền khách</h1>
        <p className={styles.subtitle}>
          Quản lý phiếu thu, phân bổ vào hóa đơn, theo dõi phần tiền ứng trước và truy vết payment → invoice → ledger.
        </p>
      </div>
      {canWrite ? (
        <div className={styles.actions}>
          <Link href="/cong-no-khach-hang/thu-tien/ghi-nhan">
            <Button type="primary" icon={<BankOutlined />}>Ghi nhận thu tiền</Button>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
