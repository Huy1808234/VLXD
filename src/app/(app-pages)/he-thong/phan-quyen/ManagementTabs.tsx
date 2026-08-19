import { Tabs } from 'antd'
import type { ReactNode } from 'react'
import styles from './RbacWorkspace.module.css'

export function ManagementTabs({
  employeesCount,
  usersCount,
  rolesCount,
  employees,
  users,
  roles,
}: {
  employeesCount: number
  usersCount: number
  rolesCount: number
  employees: ReactNode
  users: ReactNode
  roles: ReactNode
}) {
  return (
    <section className={styles.surface}>
      <Tabs
        defaultActiveKey="employees"
        className={styles.tabs}
        items={[
          { key: 'employees', label: `Nhân sự (${employeesCount})`, children: employees },
          { key: 'users', label: `Tài khoản (${usersCount})`, children: users },
          { key: 'roles', label: `Vai trò & quyền (${rolesCount})`, children: roles },
        ]}
      />
    </section>
  )
}
