import React from 'react';
import { Layout, Menu } from 'antd';
import {
  DashboardOutlined,
  ShoppingCartOutlined,
  DatabaseOutlined,
  SolutionOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from './Layout.module.css';

const { Sider } = Layout;

export function DashboardSidebar({ collapsed }: { collapsed: boolean }) {
  const pathname = usePathname();

  const menuItems = [
    {
      key: '/',
      icon: <DashboardOutlined />,
      label: <Link href="/" style={{ fontWeight: 600 }}>Tổng quan</Link>,
    },
    {
      key: '/can-xe',
      icon: <ShoppingCartOutlined />,
      label: <Link href="/can-xe" style={{ fontWeight: 600 }}>Bán Hàng</Link>,
    },
    {
      key: '/kho-bai',
      icon: <DatabaseOutlined />,
      label: <Link href="/kho-bai" style={{ fontWeight: 600 }}> Kho Bãi Và Vật Tư</Link>,
    },
    {
      key: '/don-hang',
      icon: <SolutionOutlined />,
      label: <Link href="/don-hang" style={{ fontWeight: 600 }}>Công Trình & Bán Lẻ</Link>,
    },
    {
      key: '/khach-hang',
      icon: <TeamOutlined />,
      label: <Link href="/khach-hang" style={{ fontWeight: 600 }}>Khách hàng & Đối tác</Link>,
    },
  ];

  // Logic để active menu đúng hơn kể cả khi vào trang con
  const activeKey = menuItems.find(
    (item) => item.key !== '/' && pathname.startsWith(item.key)
  )?.key || (pathname === '/' ? '/' : '');

  return (
    <Sider
      trigger={null}
      collapsible
      collapsed={collapsed}
      theme="light"
      width={256}
      className={styles.sider}
    >
      <div
        className={`${styles.logo} ${collapsed ? styles.logoCollapsed : styles.logoExpanded
          }`}
        style={{ padding: collapsed ? 0 : '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        {/* Chèn Logo bằng thẻ img. Bạn chỉ cần thả file ảnh vào thư mục public của dự án */}
        <img
          src="/logo.png"
          alt="Logo VLXD"
          style={{
            maxHeight: 'none', // Bỏ giới hạn chiều cao luôn
            maxWidth: '100%',
            width: '100%', // Luôn tràn viền chiều ngang dù thu nhỏ hay mở rộng
            objectFit: 'contain'
          }}
        />
        {/* Xóa dòng dưới nếu bạn không muốn hiện chữ bên cạnh logo */}
        {/* {!collapsed && <span style={{ marginLeft: 8, fontWeight: 'bold' }}>VLXD THỐNG NHẤT</span>} */}
      </div>
      <Menu
        theme="light"
        mode="inline"
        selectedKeys={[activeKey]}
        items={menuItems}
      />
    </Sider>
  );
}
