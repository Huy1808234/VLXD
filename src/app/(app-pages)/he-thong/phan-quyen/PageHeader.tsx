import { Button, Tag } from 'antd'
import { PlusOutlined, SafetyCertificateOutlined } from '@ant-design/icons'
import styles from './RbacWorkspace.module.css'

export function PageHeader({ onCreateEmployee }: { onCreateEmployee: () => void }) {
  return (
    <section className={styles.header}>
      <div className={styles.headerCopy}>
        <div className={styles.badgeRow}>
          <Tag className={styles.adminBadge} icon={<SafetyCertificateOutlined />}>
            Toàn quyền quản trị
          </Tag>
        </div>
        <h1 className={styles.title}>Quản lý người dùng & phân quyền</h1>
        <p className={styles.subtitle}>
          Quản trị hồ sơ nhân sự, tài khoản đăng nhập và ma trận quyền theo từng vai trò vận hành.
        </p>
      </div>
      <Button type="primary" size="large" icon={<PlusOutlined />} onClick={onCreateEmployee}>
        Thêm nhân viên
      </Button>
    </section>
  )
}
