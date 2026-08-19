import React from 'react';
import { Table, TableProps, Button, Space } from 'antd';
import { DownloadOutlined, FilterOutlined } from '@ant-design/icons';

interface StandardDataGridProps<T> extends TableProps<T> {
  onExport?: () => void;
  exportFileName?: string;
  hideToolbar?: boolean;
}

export function StandardDataGrid<T extends object>({ 
  onExport, 
  hideToolbar = false,
  ...tableProps 
}: StandardDataGridProps<T>) {
  return (
    <div className="standard-data-grid">
      {!hideToolbar && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '16px' }}>
          <Space>
            <Button icon={<FilterOutlined />}>Bộ lọc nâng cao</Button>
            <Button 
              icon={<DownloadOutlined />} 
              onClick={onExport}
            >
              Xuất Excel
            </Button>
          </Space>
        </div>
      )}
      
      <Table
        size="small" // Bắt buộc compact mode
        bordered // Rõ ràng cho ERP
        scroll={{ x: 'max-content', y: 600 }} // Freeze Header tự động
        pagination={{
          showSizeChanger: true,
          defaultPageSize: 50,
          pageSizeOptions: ['50', '100', '200'],
          showTotal: (total, range) => `${range[0]}-${range[1]} / Tổng ${total} dòng`
        }}
        {...tableProps}
      />
    </div>
  );
}
