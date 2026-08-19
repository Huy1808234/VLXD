import { Avatar, Breadcrumb, Button, Dropdown, Layout, Space, Tag } from 'antd';
import type { MenuProps } from 'antd';
import {
  BellOutlined,
  BulbFilled,
  BulbOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SettingOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { usePathname } from 'next/navigation';
import { LogoutButton } from '../auth/logout-button';
import styles from './Layout.module.css';
import type { UserRBAC } from '../../lib/rbac';

const { Header } = Layout;

const breadcrumbMap: Record<string, { title: string; parent?: string }> = {
  '/': { title: 'Tổng quan' },
  '/cong-no-khach-hang': { title: 'Công nợ khách' },
  '/ban-hang': { title: 'Bán hàng & kho' },
  '/mua-hang': { title: 'Mua hàng & công nợ' },
  '/hoa-don-thue': { title: 'Hóa đơn VAT' },
  '/he-thong/phan-quyen': { parent: 'Hệ thống', title: 'Người dùng & phân quyền' },
};

export function DashboardHeader({
  collapsed,
  setCollapsed,
  displayName,
  userEmail,
  isDarkMode,
  setIsDarkMode,
  rbac,
}: {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  displayName: string;
  userEmail: string;
  isDarkMode: boolean;
  setIsDarkMode: (isDark: boolean) => void;
  rbac?: UserRBAC;
}) {
  const pathname = usePathname();
  const breadcrumb = breadcrumbMap[pathname] ?? { title: 'VLXD Thống Nhất' };

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: 'Tài khoản',
    },
    {
      key: 'settings',
      icon: <SettingOutlined />,
      label: 'Cài đặt',
    },
    {
      type: 'divider',
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: <LogoutButton />,
    },
  ];

  return (
    <Header className={styles.header}>
      <div className={styles.headerLeft}>
        <Button
          type="text"
          icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          onClick={() => setCollapsed(!collapsed)}
          className={styles.collapseButton}
          aria-label={collapsed ? 'Mở sidebar' : 'Thu gọn sidebar'}
        />
        <Breadcrumb
          className={styles.breadcrumb}
          items={breadcrumb.parent ? [{ title: breadcrumb.parent }, { title: breadcrumb.title }] : [{ title: breadcrumb.title }]}
        />
      </div>

      <div className={styles.headerRight}>
        {rbac?.roleName ? <Tag className={styles.roleTag} color={rbac.roleName === 'Admin' ? 'red' : 'blue'}>{rbac.roleName}</Tag> : null}
        <Button type="text" shape="circle" className={styles.iconButton} icon={<BellOutlined />} aria-label="Thông báo" />
        <Button
          type="text"
          shape="circle"
          className={styles.iconButton}
          icon={isDarkMode ? <BulbFilled style={{ color: '#d9a441' }} /> : <BulbOutlined />}
          onClick={() => setIsDarkMode(!isDarkMode)}
          aria-label={isDarkMode ? 'Chế độ sáng' : 'Chế độ tối'}
        />
        <Dropdown menu={{ items: userMenuItems }} trigger={['click']}>
          <div className={styles.userInfo}>
            <Space size={10}>
              <Avatar icon={<UserOutlined />} style={{ backgroundColor: '#075da8' }} />
              <div className={styles.userText}>
                <span className={styles.userName}>{displayName}</span>
                <span className={styles.userEmail}>{userEmail}</span>
              </div>
            </Space>
          </div>
        </Dropdown>
      </div>
    </Header>
  );
}
