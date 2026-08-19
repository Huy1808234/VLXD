'use client'

import { useRef } from 'react'
import { Alert } from 'antd'
import { IdcardOutlined, SafetyCertificateOutlined, TeamOutlined, UserSwitchOutlined } from '@ant-design/icons'
import { EmployeeManagement, type EmployeeManagementHandle } from './EmployeeManagement'
import { ManagementTabs } from './ManagementTabs'
import { MetricCard } from './MetricCard'
import { PageHeader } from './PageHeader'
import { RoleManagement } from './RoleManagement'
import { UserManagement } from './UserManagement'
import type { Assignment, Employee, ManagedUser, Permission, Role } from './actions'
import styles from './RbacWorkspace.module.css'

type RbacWorkspaceData =
  | {
      authorized: false
      users: ManagedUser[]
      roles: Role[]
      permissions: Permission[]
      employees: Employee[]
      assignments: Assignment[]
    }
  | {
      authorized: true
      error: string
      users: ManagedUser[]
      roles: Role[]
      permissions: Permission[]
      employees: Employee[]
      assignments: Assignment[]
    }
  | {
      authorized: true
      users: ManagedUser[]
      roles: Role[]
      permissions: Permission[]
      employees: Employee[]
      assignments: Assignment[]
    }

export function RbacWorkspace({ data }: { data: RbacWorkspaceData }) {
  const employeeManagementRef = useRef<EmployeeManagementHandle>(null)

  if (!data.authorized) {
    return (
      <main className={styles.page}>
        <Alert
          type="error"
          showIcon
          title="Không có quyền truy cập"
          description="Chỉ Quản trị viên mới có thể quản lý nhân sự, tài khoản và phân quyền."
        />
      </main>
    )
  }

  if ('error' in data) {
    return (
      <main className={styles.page}>
        <Alert
          type="error"
          showIcon
          title="Database chưa sẵn sàng cho phân quyền"
          description={
            <div>
              <div>{data.error}</div>
              <div className={styles.errorHint}>
                Hãy chạy các migration trong thư mục <code>supabase/migrations</code> lên Supabase rồi tải lại trang.
              </div>
            </div>
          }
        />
      </main>
    )
  }

  const activeEmployees = data.employees.filter((employee) => employee.status === 'ACTIVE').length
  const inactiveEmployees = data.employees.length - activeEmployees
  const activeUsers = data.users.filter((user) => user.is_active).length

  return (
    <main className={styles.page}>
      <PageHeader onCreateEmployee={() => employeeManagementRef.current?.openCreate()} />

      <section className={styles.metrics}>
        <MetricCard
          icon={<TeamOutlined />}
          label="Nhân sự hoạt động"
          value={activeEmployees}
          helper={`${inactiveEmployees} hồ sơ ngừng hoạt động`}
        />
        <MetricCard
          icon={<UserSwitchOutlined />}
          label="Tài khoản đang mở"
          value={activeUsers}
          helper={`${data.users.length} tài khoản trong hệ thống`}
        />
        <MetricCard
          icon={<IdcardOutlined />}
          label="Vai trò vận hành"
          value={data.roles.length}
          helper="Gán theo vị trí và phạm vi nghiệp vụ"
        />
        <MetricCard
          icon={<SafetyCertificateOutlined />}
          label="Quyền hệ thống"
          value={data.permissions.length}
          helper="Đọc trực tiếp từ ma trận RBAC"
        />
      </section>

      <ManagementTabs
        employeesCount={data.employees.length}
        usersCount={data.users.length}
        rolesCount={data.roles.length}
        employees={<EmployeeManagement ref={employeeManagementRef} initialEmployees={data.employees} />}
        users={<UserManagement initialUsers={data.users} roles={data.roles} employees={data.employees} />}
        roles={<RoleManagement initialRoles={data.roles} permissions={data.permissions} assignments={data.assignments} />}
      />
    </main>
  )
}
