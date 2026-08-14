"use client";

import React, { useState } from 'react';
import { Layout, theme, ConfigProvider } from 'antd';
import styles from './ClientDashboardLayout.module.css';
import { DashboardSidebar } from '../../components/layout/sidebar';
import { DashboardHeader } from '../../components/layout/header';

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
  const [isDarkMode, setIsDarkMode] = useState(false); // Chế độ tối

  const {
    token: { colorBgContainer, borderRadiusLG },
  } = theme.useToken();

  return (
    <ConfigProvider
      theme={{
        algorithm: isDarkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: {
          colorPrimary: '#005daa', // Đổi màu chủ đạo (Primary color) theo branding của bạn
          borderRadius: 6,
        },
      }}
    >
      <Layout className={styles.layoutWrapper}>
        {/* SIDER CỐ ĐỊNH BÊN TRÁI */}
        <DashboardSidebar collapsed={collapsed} />

        {/* KHU VỰC BÊN PHẢI */}
        <Layout className={styles.rightLayout} style={{ background: colorBgContainer }}>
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
              margin: '0px',
              padding: '0px',
              background: colorBgContainer,
            }}
          >
            {children}
          </Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
