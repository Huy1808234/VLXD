import { Button, Empty } from 'antd'
import { PlusOutlined, TeamOutlined } from '@ant-design/icons'
import styles from './RbacWorkspace.module.css'

export function EmployeeEmptyState({
  isSearchResult,
  onCreate,
}: {
  isSearchResult: boolean
  onCreate: () => void
}) {
  if (isSearchResult) {
    return (
      <Empty
        className={styles.emptyState}
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <div>
            <div className={styles.emptyTitle}>Không tìm thấy hồ sơ phù hợp</div>
            <div className={styles.emptyText}>Thử đổi từ khóa, phòng ban hoặc trạng thái lọc.</div>
          </div>
        }
      />
    )
  }

  return (
    <Empty
      className={styles.emptyState}
      image={<TeamOutlined className={styles.emptyIcon} />}
      description={
        <div>
          <div className={styles.emptyTitle}>Chưa có hồ sơ nhân sự</div>
          <div className={styles.emptyText}>Tạo hồ sơ nhân viên trước khi cấp tài khoản và phân quyền hệ thống.</div>
        </div>
      }
    >
      <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
        Thêm nhân viên
      </Button>
    </Empty>
  )
}
