"use client";

import React, { useState } from 'react';
import { ConfigProvider, Layout, theme } from 'antd';
import styles from './Layout.module.css';
import { DashboardSidebar } from './sidebar';
import { DashboardHeader } from './header';
import { DashboardFooter } from './footer';
import type { UserRBAC } from '../../lib/rbac';

const { Content } = Layout;

export function ClientDashboardLayout({
  children,
  displayName,
  userEmail,
  rbac,
}: {
  children: React.ReactNode;
  displayName: string;
  userEmail: string;
  rbac: UserRBAC;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);

  return (
    <ConfigProvider
      theme={{
        algorithm: isDarkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#075da8',
          colorInfo: '#075da8',
          colorBgLayout: '#f5f7fa',
          colorBorder: '#e1e7ef',
          borderRadius: 8,
        },
      }}
    >
      <Layout className={styles.layoutWrapper}>
        <DashboardSidebar collapsed={collapsed} rbac={rbac} />

        <Layout
          className={styles.rightLayout}
          style={{
            background: isDarkMode ? '#141414' : '#f5f7fa',
            borderLeft: isDarkMode ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid rgba(0, 0, 0, 0.06)',
          }}
        >
          <DashboardHeader
            collapsed={collapsed}
            setCollapsed={setCollapsed}
            displayName={displayName}
            userEmail={userEmail}
            isDarkMode={isDarkMode}
            setIsDarkMode={setIsDarkMode}
            rbac={rbac}
          />

          <Content
            className={styles.content}
            style={{
              background: isDarkMode ? '#2c2b2bff' : '#f5f7fa',
            }}
          >
            {children}
          </Content>

          <DashboardFooter />
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
