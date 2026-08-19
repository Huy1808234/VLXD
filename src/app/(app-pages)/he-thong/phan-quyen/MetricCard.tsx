import type { ReactNode } from 'react'
import styles from './RbacWorkspace.module.css'

export function MetricCard({
  icon,
  label,
  value,
  helper,
}: {
  icon: ReactNode
  label: string
  value: number
  helper: string
}) {
  return (
    <div className={styles.metricCard}>
      <div className={styles.metricIcon}>{icon}</div>
      <div>
        <div className={styles.metricLabel}>{label}</div>
        <div className={styles.metricValue}>{value}</div>
        <div className={styles.metricHelper}>{helper}</div>
      </div>
    </div>
  )
}
