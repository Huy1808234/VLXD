import React from 'react';
import { Layout, Dropdown, Space, Avatar, Button, theme, MenuProps } from 'antd';
import {
  MenuUnfoldOutlined,
  MenuFoldOutlined,
  UserOutlined,
  LogoutOutlined,
  SettingOutlined,
  BulbOutlined,
  BulbFilled,
} from '@ant-design/icons';
import { LogoutButton } from '../auth/logout-button';
import styles from './Layout.module.css';

const { Header } = Layout;

export function DashboardHeader({
  collapsed,
  setCollapsed,
  displayName,
  userEmail,
  isDarkMode,
  setIsDarkMode,
}: {
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  displayName: string;
  userEmail: string;
  isDarkMode: boolean;
  setIsDarkMode: (isDark: boolean) => void;
}) {
  const {
    token: { colorBgContainer },
  } = theme.useToken();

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
    <Header
      className={styles.header}
      style={{ 
        background: colorBgContainer,
        borderBottom: isDarkMode ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid rgba(0, 0, 0, 0.06)' 
      }}
    >
      <div className={styles.headerLeft}>
        <Button
          type="text"
          icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          onClick={() => setCollapsed(!collapsed)}
          className={styles.collapseButton}
        />
      </div>

      <div className={styles.headerRight}>
        <Space size="middle">
          <Button
            type="text"
            shape="circle"
            icon={isDarkMode ? <BulbFilled style={{ color: '#faad14' }} /> : <BulbOutlined />}
            onClick={() => setIsDarkMode(!isDarkMode)}
            title={isDarkMode ? "Chế độ Sáng" : "Chế độ Tối"}
          />
          <Dropdown menu={{ items: userMenuItems }} trigger={['click']}>
          <div className={styles.userInfo}>
            <Space>
              <Avatar
                icon={<UserOutlined />}
                style={{ backgroundColor: '#005daa' }}
              />
              <div className={styles.userText}>
                <span className={styles.userName}>{displayName}</span>
                <span className={styles.userEmail}>{userEmail}</span>
              </div>
            </Space>
          </div>
        </Dropdown>
        </Space>
      </div>
    </Header>
  );
}
