'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  AuditOutlined,
  DashboardOutlined,
  DollarOutlined,
  InboxOutlined,
  SettingOutlined,
  ShoppingCartOutlined,
  TruckOutlined,
} from '@ant-design/icons';
import { Layout, Menu } from 'antd';
import type { MenuProps } from 'antd';
import styles from './Layout.module.css';

const { Sider } = Layout;

type MenuItem = Required<MenuProps>['items'][number];
type SidebarRBAC = {
  roleName: string;
  permissions: { module: string; action?: string }[];
} | null;

type RouteItem = {
  key: string;
  icon: ReactNode;
  label: string;
  module: string;
};

const operations: RouteItem[] = [
  { key: '/', icon: <DashboardOutlined />, label: 'Tổng quan', module: 'DASHBOARD' },
  { key: '/cong-no-khach-hang', icon: <DollarOutlined />, label: 'Công nợ khách', module: 'RECEIVABLES' },
  { key: '/ban-hang', icon: <TruckOutlined />, label: 'Bán hàng & kho', module: 'SALES' },
  { key: '/mua-hang', icon: <ShoppingCartOutlined />, label: 'Mua hàng & công nợ', module: 'PROCUREMENT' },
  { key: '/hoa-don-thue', icon: <AuditOutlined />, label: 'Hóa đơn VAT', module: 'VAT' },
];

export function DashboardSidebar({ collapsed, rbac }: { collapsed: boolean; rbac: SidebarRBAC }) {
  const pathname = usePathname();

  const hasAccess = (moduleName: string) => {
    if (!rbac) return moduleName === 'DASHBOARD';
    if (rbac.roleName === 'Admin') return true;
    return rbac.permissions.some((permission) => permission.module === moduleName);
  };

  const visibleOperations = operations
    .filter((item) => hasAccess(item.module))
    .map((item) => ({
      key: item.key,
      icon: item.icon,
      label: <Link href={item.key}>{item.label}</Link>,
    }));

  if (!hasAccess('PROCUREMENT') && hasAccess('RECEIVING')) {
    visibleOperations.push({
      key: '/mua-hang',
      icon: <InboxOutlined />,
      label: <Link href="/mua-hang">Nhập kho</Link>,
    });
  }

  const adminItems = hasAccess('SYSTEM')
    ? [{
        key: '/he-thong/phan-quyen',
        icon: <SettingOutlined />,
        label: <Link href="/he-thong/phan-quyen">Hệ thống</Link>,
      }]
    : [];

  const menuItems: MenuItem[] = [
    visibleOperations.length
      ? {
          key: 'operations',
          type: 'group',
          label: collapsed ? undefined : 'Vận hành',
          children: visibleOperations,
        }
      : null,
    adminItems.length
      ? {
          key: 'administration',
          type: 'group',
          label: collapsed ? undefined : 'Quản trị',
          children: adminItems,
        }
      : null,
  ].filter(Boolean) as MenuItem[];

  const routeKeys = [...visibleOperations, ...adminItems].map((item) => item.key);
  const selectedKey = routeKeys
    .filter((key) => key === '/' ? pathname === '/' : pathname.startsWith(key))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <Sider trigger={null} collapsible collapsed={collapsed} theme="light" width={256} className={styles.sider}>
      <div className={`${styles.logo} ${collapsed ? styles.logoCollapsed : styles.logoExpanded}`}>
        <Image
          src="/logo.png"
          alt="Logo VLXD Thống Nhất"
          width={176}
          height={52}
          priority
          className={`${styles.logoImage} ${collapsed ? styles.logoImageCollapsed : ''}`}
        />
      </div>
      <Menu
        theme="light"
        mode="inline"
        selectedKeys={selectedKey ? [selectedKey] : []}
        items={menuItems}
        className={styles.sidebarMenu}
      />
    </Sider>
  );
}
