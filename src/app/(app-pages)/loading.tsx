import React from 'react';
import { Spin } from 'antd';

export default function Loading() {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: '60vh', // Chiếm độ cao để canh giữa
        width: '100%'
      }}
    >
      <Spin size="large" description="Loading..." />
    </div>
  );
}
