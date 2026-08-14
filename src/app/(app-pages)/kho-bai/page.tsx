"use client";

import React, { useState, useEffect } from 'react';
import { Card, Table, Button, Space, Modal, Form, Input, InputNumber, Popconfirm, message, Typography, Tag, Drawer, Row, Col } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, HistoryOutlined } from '@ant-design/icons';
import { getProducts, createProduct, updateProduct, deleteProduct, getProductDetails } from '../../../data/inventory/actions';

const { Title, Text } = Typography;

export default function InventoryPage() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isDrawerVisible, setIsDrawerVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [form] = Form.useForm();
  const [messageApi, contextHolder] = message.useMessage();

  useEffect(() => {
    fetchProducts();
  }, []);

  const fetchProducts = async () => {
    setLoading(true);
    const { data, error } = await getProducts();
    if (error) {
      messageApi.error('Lỗi khi tải danh sách vật tư');
    } else {
      setProducts(data || []);
    }
    setLoading(false);
  };

  const handleOpenModal = (record?: any) => {
    if (record) {
      setEditingId(record.id);
      form.setFieldsValue(record);
    } else {
      setEditingId(null);
      form.resetFields();
    }
    setIsModalVisible(true);
  };

  const handleViewDetails = async (record: any) => {
    setIsDrawerVisible(true);
    setSelectedProduct(record);
    const { product, transactions, error } = await getProductDetails(record.id);
    if (error) {
      messageApi.error('Lỗi khi tải chi tiết vật tư');
    } else {
      setSelectedProduct(product);
      setTransactions(transactions || []);
    }
  };

  const handleSubmit = async (values: any) => {
    let result;
    if (editingId) {
      result = await updateProduct(editingId, values);
    } else {
      result = await createProduct(values);
    }

    if (result.error) {
      messageApi.error(result.error);
    } else {
      messageApi.success(editingId ? 'Đã cập nhật vật tư' : 'Đã thêm vật tư mới');
      setIsModalVisible(false);
      fetchProducts();
    }
  };

  const handleDelete = async (id: string) => {
    const result = await deleteProduct(id);
    if (result.error) {
      messageApi.error(result.error);
    } else {
      messageApi.success('Đã ngừng kinh doanh vật tư');
      fetchProducts();
    }
  };

  const columns = [
    { title: 'Tên Vật Tư', dataIndex: 'name', key: 'name', render: (text: string, record: any) => <a onClick={() => handleViewDetails(record)}>{text}</a> },
    { title: 'Đơn vị tính', dataIndex: 'unit', key: 'unit' },
    { title: 'Tồn kho', dataIndex: 'stock_quantity', key: 'stock_quantity', render: (stock: number) => (
      <Tag color={stock > 0 ? 'green' : 'red'}>{stock}</Tag>
    )},
    { title: 'Giá Bán Lẻ', dataIndex: 'retail_price', key: 'retail_price', render: (price: number) => `${price.toLocaleString()} đ` },
    { title: 'Giá Sỉ (Công Trình)', dataIndex: 'wholesale_price', key: 'wholesale_price', render: (price: number) => `${price.toLocaleString()} đ` },
    { title: 'Hành động', key: 'action', render: (_: any, record: any) => (
      <Space size="middle">
        <Button type="text" icon={<HistoryOutlined />} onClick={() => handleViewDetails(record)} title="Xem chi tiết" />
        <Button type="text" icon={<EditOutlined />} onClick={() => handleOpenModal(record)} />
        <Popconfirm
          title="Ngừng kinh doanh vật tư này?"
          description="Sản phẩm sẽ bị ẩn khỏi danh sách nhưng vẫn giữ lịch sử bán hàng."
          onConfirm={() => handleDelete(record.id)}
          okText="Đồng ý"
          cancelText="Hủy"
        >
          <Button type="text" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      </Space>
    )},
  ];

  const transactionColumns = [
    { title: 'Ngày', dataIndex: 'created_at', key: 'created_at', render: (date: string) => new Date(date).toLocaleString('vi-VN') },
    { title: 'Loại', dataIndex: 'transaction_type', key: 'transaction_type', render: (type: string) => {
        const typeMap: any = { 'IMPORT': 'Nhập kho', 'SALE': 'Xuất bán', 'ADJUSTMENT': 'Điều chỉnh' };
        const colorMap: any = { 'IMPORT': 'blue', 'SALE': 'orange', 'ADJUSTMENT': 'purple' };
        return <Tag color={colorMap[type] || 'default'}>{typeMap[type] || type}</Tag>;
    }},
    { title: 'SL Thay Đổi', dataIndex: 'quantity_changed', key: 'quantity_changed', render: (qty: number, record: any) => (
      <Text type={record.transaction_type === 'SALE' ? 'danger' : 'success'}>
        {record.transaction_type === 'SALE' ? '-' : '+'}{Math.abs(qty)}
      </Text>
    )},
    { title: 'Tồn Sau Giao Dịch', dataIndex: 'stock_after', key: 'stock_after' },
    { title: 'Ghi chú', dataIndex: 'note', key: 'note' },
  ];

  return (
    <div style={{ padding: '24px' }}>
      {contextHolder}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <Title level={3} style={{ margin: 0 }}>Quản lý Kho bãi & Vật tư</Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => handleOpenModal()}>
          Thêm Vật Tư Mới
        </Button>
      </div>

      <Card variant="borderless" styles={{ body: { padding: 0 } }}>
        <Table 
          columns={columns} 
          dataSource={products} 
          rowKey="id" 
          loading={loading}
          pagination={{ defaultPageSize: 10 }}
        />
      </Card>

      <Modal
        title={editingId ? 'Cập nhật Vật Tư' : 'Thêm Vật Tư Mới'}
        open={isModalVisible}
        onCancel={() => setIsModalVisible(false)}
        footer={null}
        destroyOnHidden
      >
        <Form layout="vertical" form={form} onFinish={handleSubmit}>
          <Form.Item name="name" label="Tên vật tư" rules={[{ required: true, message: 'Vui lòng nhập tên vật tư' }]}>
            <Input placeholder="Ví dụ: Cát xây tô" />
          </Form.Item>
          <Form.Item name="unit" label="Đơn vị tính" rules={[{ required: true, message: 'Vui lòng nhập đơn vị tính' }]}>
            <Input placeholder="Ví dụ: Khối, Bao, Viên" />
          </Form.Item>
          
          <div style={{ display: 'flex', gap: 16 }}>
            <Form.Item name="retail_price" label="Giá bán lẻ (đ)" style={{ flex: 1 }} rules={[{ required: true }]}>
              <InputNumber style={{ width: '100%' }} formatter={value => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')} parser={value => value?.replace(/\$\s?|(,*)/g, '') as unknown as number} />
            </Form.Item>
            <Form.Item name="wholesale_price" label="Giá công trình (đ)" style={{ flex: 1 }} rules={[{ required: true }]}>
              <InputNumber style={{ width: '100%' }} formatter={value => `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')} parser={value => value?.replace(/\$\s?|(,*)/g, '') as unknown as number} />
            </Form.Item>
          </div>

          <Form.Item name="stock_quantity" label="Tồn kho hiện tại" rules={[{ required: true }]}>
             <InputNumber style={{ width: '100%' }} min={0} />
          </Form.Item>
          
          {editingId && (
            <Form.Item name="note" label="Ghi chú điều chỉnh (Nếu có)">
              <Input.TextArea placeholder="Lý do thay đổi số lượng tồn kho..." />
            </Form.Item>
          )}

          <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
            <Space>
              <Button onClick={() => setIsModalVisible(false)}>Hủy</Button>
              <Button type="primary" htmlType="submit">Lưu lại</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title={`Chi tiết: ${selectedProduct?.name || ''}`}
        placement="right"
        size="large"
        onClose={() => setIsDrawerVisible(false)}
        open={isDrawerVisible}
      >
        {selectedProduct && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <Card title="Thông tin chung" size="small">
              <Row gutter={[16, 16]}>
                <Col span={8}><Text type="secondary">Tồn kho:</Text> <Tag color="green">{selectedProduct.stock_quantity}</Tag></Col>
                <Col span={8}><Text type="secondary">Đơn vị:</Text> <Text strong>{selectedProduct.unit}</Text></Col>
                <Col span={8}><Text type="secondary">Trạng thái:</Text> <Tag color={selectedProduct.is_active ? 'blue' : 'red'}>{selectedProduct.is_active ? 'Đang bán' : 'Ngừng KD'}</Tag></Col>
                <Col span={12}><Text type="secondary">Giá bán lẻ:</Text> <Text strong>{selectedProduct.retail_price.toLocaleString()} đ</Text></Col>
                <Col span={12}><Text type="secondary">Giá công trình:</Text> <Text strong>{selectedProduct.wholesale_price.toLocaleString()} đ</Text></Col>
              </Row>
            </Card>

            <div>
              <Title level={5}>Lịch sử Xuất / Nhập Kho</Title>
              <Table 
                columns={transactionColumns} 
                dataSource={transactions} 
                rowKey="id"
                pagination={{ defaultPageSize: 10 }}
                size="small"
              />
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
