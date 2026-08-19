import { Button, Dropdown, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { EditOutlined, MoreOutlined, StopOutlined, UnlockOutlined } from '@ant-design/icons'
import type { Employee } from './actions'
import { EmployeeEmptyState } from './EmployeeEmptyState'
import styles from './RbacWorkspace.module.css'

function statusBadge(status: Employee['status']) {
  return status === 'ACTIVE' ? (
    <Tag className={styles.statusActive}>Hoạt động</Tag>
  ) : (
    <Tag className={styles.statusInactive}>Ngừng hoạt động</Tag>
  )
}

export function EmployeeTable({
  employees,
  loading,
  isFiltered,
  onCreate,
  onEdit,
  onToggleStatus,
}: {
  employees: Employee[]
  loading: boolean
  isFiltered: boolean
  onCreate: () => void
  onEdit: (employee: Employee) => void
  onToggleStatus: (employee: Employee) => void
}) {
  const columns: ColumnsType<Employee> = [
    {
      title: 'Mã NV',
      dataIndex: 'employee_code',
      width: 124,
      fixed: 'left',
      render: (value: string) => <strong className={styles.codeText}>{value}</strong>,
    },
    {
      title: 'Họ tên',
      dataIndex: 'full_name',
      width: 230,
      render: (value: string, employee) => (
        <div>
          <div className={styles.primaryText}>{value}</div>
          <div className={styles.secondaryText}>{employee.email || employee.phone || 'Chưa có liên hệ'}</div>
        </div>
      ),
    },
    {
      title: 'Phòng ban',
      dataIndex: 'department',
      width: 180,
      render: (value: string | null) => value || <span className={styles.muted}>Chưa có</span>,
    },
    {
      title: 'Chức vụ',
      dataIndex: 'position',
      width: 190,
      render: (value: string | null) => value || <span className={styles.muted}>Chưa có</span>,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 150,
      render: (value: Employee['status']) => statusBadge(value),
    },
    {
      title: '',
      width: 64,
      align: 'right',
      fixed: 'right',
      render: (_: unknown, employee) => (
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'edit', icon: <EditOutlined />, label: 'Sửa hồ sơ' },
              {
                key: 'toggle',
                icon: employee.status === 'ACTIVE' ? <StopOutlined /> : <UnlockOutlined />,
                label: employee.status === 'ACTIVE' ? 'Khóa hồ sơ' : 'Mở lại hồ sơ',
                danger: employee.status === 'ACTIVE',
              },
            ],
            onClick: ({ key }) => {
              if (key === 'edit') onEdit(employee)
              if (key === 'toggle') onToggleStatus(employee)
            },
          }}
        >
          <Button type="text" icon={<MoreOutlined />} aria-label={`Thao tác với ${employee.full_name}`} />
        </Dropdown>
      ),
    },
  ]

  return (
    <Table
      dataSource={employees}
      rowKey="id"
      loading={loading}
      size="middle"
      scroll={{ x: 980 }}
      columns={columns}
      pagination={{
        pageSize: 10,
        showSizeChanger: true,
        pageSizeOptions: [10, 20, 50],
        showTotal: (total, range) => `${range[0]}-${range[1]} / ${total} hồ sơ`,
      }}
      locale={{
        emptyText: loading ? null : <EmployeeEmptyState isSearchResult={isFiltered} onCreate={onCreate} />,
      }}
      className={styles.dataTable}
    />
  )
}
