import React from 'react';
import { getUserRBAC } from '../../lib/rbac';
import { DashboardMetrics } from './DashboardMetrics';

export default async function DashboardOverview() {
  const rbac = await getUserRBAC();

  return (
    <div style={{ padding: '24px' }}>
      <h1 style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '24px' }}>Tổng quan</h1>
      
      {!rbac ? (
        <div style={{ 
          background: '#fff3cd', 
          color: '#856404', 
          padding: '24px', 
          borderRadius: '8px', 
          textAlign: 'center',
          border: '1px solid #ffeeba',
          marginTop: '40px'
        }}>
          <h2 style={{ fontSize: '20px', fontWeight: 'bold', marginBottom: '16px' }}>Tài khoản đang chờ phê duyệt</h2>
          <p style={{ fontSize: '16px' }}>Tài khoản của bạn đang chờ Quản trị viên phê duyệt cấp quyền. Vui lòng liên hệ bộ phận IT.</p>
        </div>
      ) : (
        <DashboardMetrics />
      )}
    </div>
  );
}
