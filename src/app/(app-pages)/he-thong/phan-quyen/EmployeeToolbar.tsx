import { Button, Input, Select, Space } from 'antd'
import { FilterOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import styles from './RbacWorkspace.module.css'

export type EmployeeStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE'

export function EmployeeToolbar({
  keyword,
  department,
  status,
  departments,
  onKeywordChange,
  onDepartmentChange,
  onStatusChange,
  onCreate,
}: {
  keyword: string
  department: string
  status: EmployeeStatusFilter
  departments: string[]
  onKeywordChange: (value: string) => void
  onDepartmentChange: (value: string) => void
  onStatusChange: (value: EmployeeStatusFilter) => void
  onCreate: () => void
}) {
  return (
    <div className={styles.panelToolbar}>
      <div>
        <div className={styles.panelTitle}>Hồ sơ nhân sự</div>
        <div className={styles.panelText}>Tạo và duy trì thông tin nhân viên trước khi cấp tài khoản đăng nhập.</div>
      </div>
      <Space wrap className={styles.toolbarActions}>
        <Input
          className={styles.search}
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Tìm mã, tên, email"
          value={keyword}
          onChange={(event) => onKeywordChange(event.target.value)}
        />
        <Select
          className={styles.filter}
          value={department}
          suffixIcon={<FilterOutlined />}
          options={[
            { value: 'ALL', label: 'Tất cả phòng ban' },
            ...departments.map((item) => ({ value: item, label: item })),
          ]}
          onChange={onDepartmentChange}
        />
        <Select
          className={styles.filter}
          value={status}
          options={[
            { value: 'ALL', label: 'Tất cả trạng thái' },
            { value: 'ACTIVE', label: 'Hoạt động' },
            { value: 'INACTIVE', label: 'Ngừng hoạt động' },
          ]}
          onChange={onStatusChange}
        />
        <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
          Thêm nhân viên
        </Button>
      </Space>
    </div>
  )
}
