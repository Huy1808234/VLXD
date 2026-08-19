'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Dropdown, Empty, Form, Input, Modal, Select, Space, Table, message as antdMessage } from 'antd'
import { LockOutlined, MoreOutlined, PlusOutlined, SearchOutlined, UserSwitchOutlined } from '@ant-design/icons'
import type { Employee, ManagedUser, Role } from './actions'
import { createUserAccount, setUserActive, updateUserRole } from './actions'
import styles from './RbacWorkspace.module.css'

type CreateUserForm = {
  employeeId: string
  roleId: string
  email: string
  password: string
}

export function UserManagement({
  initialUsers,
  roles,
  employees,
}: {
  initialUsers: ManagedUser[]
  roles: Role[]
  employees: Employee[]
}) {
  const router = useRouter()
  const [users, setUsers] = useState(initialUsers)
  const [keyword, setKeyword] = useState('')
  const [loading, setLoading] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [form] = Form.useForm<CreateUserForm>()

  const linkedEmployeeIds = useMemo(() => new Set(users.map((user) => user.employees?.id).filter(Boolean)), [users])
  const availableEmployees = employees.filter((employee) => employee.status === 'ACTIVE' && !linkedEmployeeIds.has(employee.id))
  const filteredUsers = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    if (!q) return users
    return users.filter((user) =>
      [user.full_name, user.roles?.name, user.employees?.employee_code, user.employees?.department]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q)),
    )
  }, [keyword, users])

  async function changeRole(userId: string, roleId: string | null) {
    setLoading(true)
    const result = await updateUserRole(userId, roleId)
    setLoading(false)

    if (!result.success) return antdMessage.open({ type: 'error', content: result.error })

    const role = roles.find((item) => item.id === roleId)
    setUsers(users.map((user) => user.id === userId ? { ...user, role_id: roleId, roles: role ? { name: role.name } : null } : user))
    antdMessage.open({ type: 'success', content: 'Đã cập nhật vai trò.' })
  }

  async function toggleUser(user: ManagedUser) {
    setLoading(true)
    const result = await setUserActive(user.id, !user.is_active)
    setLoading(false)

    if (!result.success) return antdMessage.open({ type: 'error', content: result.error })
    setUsers(users.map((item) => item.id === user.id ? { ...item, is_active: !item.is_active } : item))
  }

  async function submit(values: CreateUserForm) {
    setLoading(true)
    const result = await createUserAccount(values)
    setLoading(false)

    if (!result.success) return antdMessage.open({ type: 'error', content: result.error })

    setCreateOpen(false)
    form.resetFields()
    antdMessage.open({ type: 'success', content: 'Đã tạo tài khoản và gán vai trò.' })
    router.refresh()
  }

  return (
    <div className={styles.panel}>
      <div className={styles.panelToolbar}>
        <div>
          <div className={styles.panelTitle}>Tài khoản đăng nhập</div>
          <div className={styles.panelText}>Liên kết Supabase Auth với nhân viên và vai trò vận hành.</div>
        </div>
        <Space wrap className={styles.toolbarActions}>
          <Input
            className={styles.search}
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Tìm nhân viên, mã NV, vai trò"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            Tạo tài khoản
          </Button>
        </Space>
      </div>

      <Table
        dataSource={filteredUsers}
        rowKey="id"
        loading={loading}
        size="middle"
        scroll={{ x: 980 }}
        className={styles.dataTable}
        pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 20, 50] }}
        locale={{
          emptyText: loading ? null : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={keyword.trim() ? 'Không tìm thấy tài khoản phù hợp' : 'Chưa có tài khoản đăng nhập'} />
          ),
        }}
        columns={[
          { title: 'Nhân viên', width: 240, render: (_: unknown, user: ManagedUser) => <strong className={styles.primaryText}>{user.employees?.full_name ?? user.full_name}</strong> },
          { title: 'Mã NV', width: 120, render: (_: unknown, user: ManagedUser) => user.employees?.employee_code ?? <span className={styles.muted}>Chưa gán</span> },
          { title: 'Phòng ban', width: 180, render: (_: unknown, user: ManagedUser) => user.employees?.department ?? <span className={styles.muted}>Chưa có</span> },
          {
            title: 'Vai trò',
            width: 220,
            render: (_: unknown, user: ManagedUser) => (
              <Select
                allowClear
                style={{ width: 190 }}
                value={user.role_id ?? undefined}
                onChange={(value) => changeRole(user.id, value ?? null)}
                options={roles.map((role) => ({ label: role.name, value: role.id }))}
                placeholder="Chưa cấp quyền"
              />
            ),
          },
          {
            title: 'Trạng thái',
            width: 150,
            render: (_: unknown, user: ManagedUser) => (
              <span className={user.is_active ? styles.statusActive : styles.statusInactive}>
                {user.is_active ? 'Hoạt động' : 'Đã khóa'}
              </span>
            ),
          },
          {
            title: '',
            width: 64,
            align: 'right',
            render: (_: unknown, user: ManagedUser) => (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [{
                    key: 'toggle',
                    icon: user.is_active ? <LockOutlined /> : <UserSwitchOutlined />,
                    label: user.is_active ? 'Khóa tài khoản' : 'Kích hoạt tài khoản',
                    danger: user.is_active,
                  }],
                  onClick: () => toggleUser(user),
                }}
              >
                <Button type="text" icon={<MoreOutlined />} aria-label={`Thao tác với ${user.full_name}`} />
              </Dropdown>
            ),
          },
        ]}
      />

      <Modal title="Tạo tài khoản nhân viên" open={createOpen} onCancel={() => setCreateOpen(false)} footer={null} forceRender destroyOnHidden>
        <Form form={form} layout="vertical" onFinish={submit}>
          <Form.Item name="employeeId" label="Nhân viên" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={availableEmployees.map((employee) => ({ value: employee.id, label: `${employee.employee_code} - ${employee.full_name}` }))}
            />
          </Form.Item>
          <Form.Item name="roleId" label="Vai trò" rules={[{ required: true }]}>
            <Select options={roles.map((role) => ({ value: role.id, label: role.name }))} />
          </Form.Item>
          <Form.Item name="email" label="Email đăng nhập" rules={[{ required: true, type: 'email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="password" label="Mật khẩu khởi tạo" rules={[{ required: true, min: 8 }]}>
            <Input.Password />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={loading}>Tạo tài khoản</Button>
        </Form>
      </Modal>
    </div>
  )
}
