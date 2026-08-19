'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Checkbox, Dropdown, Empty, Form, Input, Modal, Space, Table, Tag, message as antdMessage } from 'antd'
import { EditOutlined, MoreOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import type { Permission, Role } from './actions'
import { createRole, saveRolePermissions } from './actions'
import styles from './RbacWorkspace.module.css'

type Assignment = { role_id: string; permission_id: string }

const moduleLabels: Record<string, string> = {
  DASHBOARD: 'Tổng quan',
  SALES: 'Bán hàng',
  ORDERS: 'Đơn hàng',
  CUSTOMERS: 'Khách hàng',
  INVENTORY: 'Kho bãi',
  DISPATCH: 'Điều phối',
  ACCOUNTING: 'Kế toán',
  PROCUREMENT: 'Mua hàng',
  RECEIVING: 'Nhập kho',
  RECEIVABLES: 'Công nợ khách',
  VAT: 'Hóa đơn VAT',
  SYSTEM: 'Hệ thống',
}

function permissionColor(action: string) {
  if (action === 'WRITE') return 'blue'
  if (action === 'DELETE') return 'red'
  return 'green'
}

export function RoleManagement({
  initialRoles,
  permissions,
  assignments,
}: {
  initialRoles: Role[]
  permissions: Permission[]
  assignments: Assignment[]
}) {
  const router = useRouter()
  const [keyword, setKeyword] = useState('')
  const [selected, setSelected] = useState<Role | null>(null)
  const [selectedPermissionIds, setSelectedPermissionIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [form] = Form.useForm<{ name: string; description?: string }>()

  const filteredRoles = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    if (!q) return initialRoles
    return initialRoles.filter((role) => [role.name, role.description].filter(Boolean).some((value) => String(value).toLowerCase().includes(q)))
  }, [initialRoles, keyword])

  const permissionGroups = useMemo(() => permissions.reduce<Record<string, Permission[]>>((groups, permission) => {
    ;(groups[permission.module_name] ??= []).push(permission)
    return groups
  }, {}), [permissions])

  const assignmentMap = useMemo(() => assignments.reduce<Record<string, Set<string>>>((map, assignment) => {
    ;(map[assignment.role_id] ??= new Set()).add(assignment.permission_id)
    return map
  }, {}), [assignments])

  function openPermissions(role: Role) {
    setSelected(role)
    setSelectedPermissionIds(assignments.filter((item) => item.role_id === role.id).map((item) => item.permission_id))
  }

  async function savePermissions() {
    if (!selected) return

    setSaving(true)
    const result = await saveRolePermissions(selected.id, selectedPermissionIds)
    setSaving(false)

    if (!result.success) return antdMessage.open({ type: 'error', content: result.error })

    antdMessage.open({ type: 'success', content: 'Đã cập nhật quyền cho vai trò.' })
    setSelected(null)
    router.refresh()
  }

  async function submitRole(values: { name: string; description?: string }) {
    setSaving(true)
    const result = await createRole(values)
    setSaving(false)

    if (!result.success) return antdMessage.open({ type: 'error', content: result.error })

    setCreateOpen(false)
    form.resetFields()
    antdMessage.open({ type: 'success', content: 'Đã tạo vai trò.' })
    router.refresh()
  }

  return (
    <div className={styles.panel}>
      <div className={styles.panelToolbar}>
        <div>
          <div className={styles.panelTitle}>Vai trò & ma trận quyền</div>
          <div className={styles.panelText}>Vai trò quyết định menu, thao tác và vùng dữ liệu nhân viên được phép truy cập.</div>
        </div>
        <Space wrap className={styles.toolbarActions}>
          <Input
            className={styles.search}
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Tìm vai trò"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
            Thêm vai trò
          </Button>
        </Space>
      </div>

      <Table
        dataSource={filteredRoles}
        rowKey="id"
        loading={saving}
        size="middle"
        scroll={{ x: 900 }}
        className={styles.dataTable}
        pagination={{ pageSize: 10, showSizeChanger: true, pageSizeOptions: [10, 20, 50] }}
        locale={{
          emptyText: saving ? null : (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={keyword.trim() ? 'Không tìm thấy vai trò phù hợp' : 'Chưa có vai trò'} />
          ),
        }}
        expandable={{
          expandedRowRender: (role) => {
            const rolePermissionIds = assignmentMap[role.id] ?? new Set<string>()
            const modules = Object.entries(permissionGroups).filter(([, modulePermissions]) =>
              modulePermissions.some((permission) => rolePermissionIds.has(permission.id)),
            )
            return modules.length ? (
              <Space wrap>
                {modules.map(([module, modulePermissions]) => (
                  <span key={module} className={styles.permissionSummary}>
                    <strong>{moduleLabels[module] ?? module}</strong>{' '}
                    {modulePermissions.filter((permission) => rolePermissionIds.has(permission.id)).map((permission) => (
                      <Tag key={permission.id} color={permissionColor(permission.action)}>{permission.action}</Tag>
                    ))}
                  </span>
                ))}
              </Space>
            ) : <span className={styles.muted}>Chưa được gán quyền.</span>
          },
        }}
        columns={[
          { title: 'Vai trò', dataIndex: 'name', width: 190, render: (name: string) => <Tag color={name === 'Admin' ? 'red' : 'blue'}>{name}</Tag> },
          { title: 'Mô tả', dataIndex: 'description', render: (value: string | null) => value || <span className={styles.muted}>Chưa có</span> },
          {
            title: 'Số quyền',
            width: 120,
            align: 'right',
            render: (_: unknown, role: Role) => assignmentMap[role.id]?.size ?? 0,
          },
          {
            title: '',
            width: 64,
            align: 'right',
            render: (_: unknown, role: Role) => (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: [{ key: 'permissions', icon: <EditOutlined />, label: 'Thiết lập quyền' }],
                  onClick: () => openPermissions(role),
                }}
              >
                <Button type="text" icon={<MoreOutlined />} aria-label={`Thao tác với vai trò ${role.name}`} />
              </Dropdown>
            ),
          },
        ]}
      />

      <Modal
        title={`Ma trận quyền: ${selected?.name ?? ''}`}
        open={!!selected}
        onCancel={() => setSelected(null)}
        onOk={savePermissions}
        confirmLoading={saving}
        okText="Lưu quyền"
        width={760}
      >
        {Object.entries(permissionGroups).map(([module, modulePermissions]) => (
          <div key={module} className={styles.permissionModule}>
            <div className={styles.permissionModuleTitle}>{moduleLabels[module] ?? module}</div>
            <Checkbox.Group
              value={selectedPermissionIds}
              onChange={(values) => setSelectedPermissionIds(values as string[])}
              style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}
            >
              {modulePermissions.map((permission) => (
                <Checkbox value={permission.id} key={permission.id}>
                  {permission.action}
                  {permission.description ? <span className={styles.muted}> - {permission.description}</span> : null}
                </Checkbox>
              ))}
            </Checkbox.Group>
          </div>
        ))}
      </Modal>

      <Modal title="Thêm vai trò" open={createOpen} onCancel={() => setCreateOpen(false)} footer={null} forceRender destroyOnHidden>
        <Form form={form} layout="vertical" onFinish={submitRole}>
          <Form.Item name="name" label="Tên vai trò" rules={[{ required: true }]}>
            <Input placeholder="Ví dụ: Điều phối" />
          </Form.Item>
          <Form.Item name="description" label="Mô tả">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={saving}>Tạo vai trò</Button>
        </Form>
      </Modal>
    </div>
  )
}
