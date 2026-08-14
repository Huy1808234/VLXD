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
      VLXD Thống Nhất ©{new Date().getFullYear()} - Hệ thống quản lý ERP chuyên nghiệp
    </Footer>
  );
}
