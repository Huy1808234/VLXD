"use client";

import React, { useState } from 'react';
import { Layout, theme, ConfigProvider } from 'antd';
import styles from './Layout.module.css';
import { DashboardSidebar } from './sidebar';
import { DashboardHeader } from './header';
import { DashboardFooter } from './footer';

const { Content } = Layout;

export function ClientDashboardLayout({
  children,
  displayName,
  userEmail,
}: {
  children: React.ReactNode;
  displayName: string;
  userEmail: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);

  const {
    token: { colorBgContainer, borderRadiusLG },
  } = theme.useToken();

  return (
    <ConfigProvider
      theme={{
        algorithm: isDarkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#005daa', // Đổi màu chủ đạo (Primary color) theo branding của bạn
          borderRadius: 5,
        },
      }}
    >
      <Layout className={styles.layoutWrapper}>
        {/* SIDER CỐ ĐỊNH BÊN TRÁI */}
        <DashboardSidebar collapsed={collapsed} />

        {/* KHU VỰC BÊN PHẢI */}
        <Layout
          className={styles.rightLayout}
          style={{
            background: isDarkMode ? '#141414' : '#ffffff',
            borderLeft: isDarkMode ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid rgba(0, 0, 0, 0.06)'
          }}
        >
          {/* HEADER CỐ ĐỊNH */}
          <DashboardHeader
            collapsed={collapsed}
            setCollapsed={setCollapsed}
            displayName={displayName}
            userEmail={userEmail}
            isDarkMode={isDarkMode}
            setIsDarkMode={setIsDarkMode}
          />

          {/* CONTENT CÓ THANH CUỘN ĐỘC LẬP */}
          <Content
            className={styles.content}
            style={{
              background: isDarkMode ? '#2c2b2bff' : '#fcf9f9ff',
              borderRadius: borderRadiusLG,
            }}
          >
            {children}
          </Content>

          {/* FOOTER */}
          <DashboardFooter />
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
