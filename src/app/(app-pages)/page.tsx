"use client";

import React from 'react';
import { Card, Typography, Row, Col, Statistic, Table, Button, Space, Tag } from 'antd';
import { AppstoreOutlined, ShoppingCartOutlined, CarOutlined, PlusOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';

const { Title, Paragraph } = Typography;

export default function OverviewPage() {
  const columns = [
    { title: 'Mã Đơn', dataIndex: 'id', key: 'id', render: (text: string) => <a>{text}</a> },
    { title: 'Khách hàng', dataIndex: 'customer', key: 'customer' },
    { title: 'Trạng thái', dataIndex: 'status', key: 'status', render: (status: string) => (
      <Tag color={status === 'Hoàn thành' ? 'green' : 'orange'}>{status}</Tag>
    )},
    { title: 'Tổng tiền', dataIndex: 'total', key: 'total' },
    { title: 'Hành động', key: 'action', render: () => (
      <Space size="middle">
        <Button type="text" icon={<EditOutlined />} />
        <Button type="text" danger icon={<DeleteOutlined />} />
      </Space>
    )},
  ];

  const data = [
    { key: '1', id: 'DH001', customer: 'Nguyễn Văn A', status: 'Đang giao', total: '15,000,000 đ' },
    { key: '2', id: 'DH002', customer: 'Công ty Xây dựng ABC', status: 'Hoàn thành', total: '120,500,000 đ' },
    { key: '3', id: 'DH003', customer: 'Trần Thị B', status: 'Hoàn thành', total: '3,200,000 đ' },
  ];

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <Title level={3} style={{ marginTop: 0 }}>Tổng quan hệ thống</Title>
        <Paragraph type="secondary">Demo các UI Components chuẩn của Ant Design trên giao diện nền.</Paragraph>
      </div>

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} lg={8}>
          <Card bordered={false} style={{ height: '100%' }}>
            <Statistic title="Chuyến xe hôm nay" value={24} prefix={<CarOutlined />} valueStyle={{ color: '#005daa' }} />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <Card bordered={false} style={{ height: '100%' }}>
            <Statistic title="Khối lượng xuất (m³)" value={158.5} prefix={<AppstoreOutlined />} valueStyle={{ color: '#005daa' }} />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={8}>
          <Card bordered={false} style={{ height: '100%' }}>
            <Statistic title="Đơn hàng đang chờ" value={5} prefix={<ShoppingCartOutlined />} valueStyle={{ color: '#cf1322' }} />
          </Card>
        </Col>
      </Row>

      <Card title="Giao diện Nút bấm (Buttons)" bordered={false}>
        <Space wrap>
          <Button type="primary" icon={<PlusOutlined />}>Thêm mới (Primary)</Button>
          <Button>Mặc định (Secondary)</Button>
          <Button type="dashed">Nút đứt nét</Button>
          <Button type="primary" danger>Nút Xóa (Danger)</Button>
          <Button disabled>Vô hiệu hóa (Disabled)</Button>
          <Button type="link">Dạng Link</Button>
        </Space>
      </Card>

      <Card title="Bảng dữ liệu mẫu (Data Table)" bordered={false} styles={{ body: { padding: 0 } }}>
        <Table columns={columns} dataSource={data} pagination={false} />
      </Card>
    </div>
  );
}
