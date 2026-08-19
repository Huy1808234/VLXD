import React from 'react';
import { Layout } from 'antd';

const { Footer } = Layout;

export function DashboardFooter() {
  return (
    <Footer
      style={{
        textAlign: 'center',
        color: '#888',
        padding: '12px 24px',
        fontSize: '13px',
        background: 'transparent',
      }}
    >
      VLXD Thống Nhất ©<span suppressHydrationWarning>{new Date().getFullYear()}</span> - Hệ thống quản lý ERP Vật Liệu Xây Dựng Thống Nhất
    </Footer>
  );
}
