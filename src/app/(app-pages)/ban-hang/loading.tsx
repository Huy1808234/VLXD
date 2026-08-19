import { Skeleton } from "antd";
import styles from "./SalesOrdersWorkspace.module.css";

export default function Loading() {
  return (
    <div className={styles.page}>
      <Skeleton active title paragraph={{ rows: 2 }} />
      <div className={styles.summaryGrid}>
        {[1, 2, 3, 4, 5].map((item) => (
          <div className={styles.metricCard} key={item}>
            <Skeleton active paragraph={{ rows: 2 }} title={false} />
          </div>
        ))}
      </div>
      <div className={styles.surface}>
        <div className={styles.tableWrap}>
          <Skeleton active paragraph={{ rows: 8 }} />
        </div>
      </div>
    </div>
  );
}
