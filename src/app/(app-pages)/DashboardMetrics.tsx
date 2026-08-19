"use client";

import React from 'react';
import { Card, Col, Row, Statistic } from 'antd';
import { ArrowUpOutlined } from '@ant-design/icons';

export function DashboardMetrics() {
  return (
    <>
      <Row gutter={16}>
        <Col span={6}>
          <Card variant="borderless">
            <Statistic
              title="Doanh thu hôm nay"
              value={112893000}
              precision={0}
              styles={{ content: { color: '#3f8600' } }}
              prefix={<ArrowUpOutlined />}
              suffix="₫"
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card variant="borderless">
            <Statistic
              title="Đơn hàng mới"
              value={93}
              precision={0}
              styles={{ content: { color: '#3f8600' } }}
              prefix={<ArrowUpOutlined />}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card variant="borderless">
            <Statistic
              title="Lượt xuất kho"
              value={42}
              precision={0}
              styles={{ content: { color: '#1677ff' } }}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card variant="borderless">
            <Statistic
              title="Vật tư cảnh báo hết"
              value={4}
              precision={0}
              styles={{ content: { color: '#cf1322' } }}
            />
          </Card>
        </Col>
      </Row>
      
      <div style={{ marginTop: '24px' }}>
        <Card title="Hoạt động gần đây" variant="borderless">
          <p style={{ color: '#888' }}>Chưa có hoạt động nào được ghi nhận.</p>
        </Card>
      </div>
    </>
  );
}
