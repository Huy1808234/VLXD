import { Skeleton } from "antd";
import styles from "../ReceivablesWorkspace.module.css";

export default function CustomerPaymentLoading() {
  return (
    <div className={styles.page}>
      <Skeleton active paragraph={{ rows: 2 }} />
      <div className={styles.summaryGrid}>
        {[1, 2, 3, 4, 5].map((item) => (
          <div className={styles.metricCard} key={item}>
            <Skeleton active paragraph={{ rows: 2 }} />
          </div>
        ))}
      </div>
      <div className={styles.surface}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    </div>
  );
}
