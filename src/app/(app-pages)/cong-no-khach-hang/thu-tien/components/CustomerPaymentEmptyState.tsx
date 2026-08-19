"use client";

import { Button, Empty } from "antd";
import { BankOutlined, ClearOutlined } from "@ant-design/icons";
import Link from "next/link";

export function CustomerPaymentEmptyState({ filtered, canWrite, onClear }: { filtered: boolean; canWrite: boolean; onClear: () => void }) {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <div>
          <strong>{filtered ? "Không tìm thấy phiếu thu phù hợp" : "Chưa có phiếu thu khách"}</strong>
          <div style={{ marginTop: 6, color: "#64748b" }}>
            {filtered ? "Thử xóa bớt điều kiện lọc hoặc tìm bằng mã payment/reference." : "Ghi nhận khoản thu đầu tiên để backend tự phân bổ vào hóa đơn còn nợ hoặc giữ phần ứng trước."}
          </div>
        </div>
      }
    >
      {filtered ? (
        <Button icon={<ClearOutlined />} onClick={onClear}>Xóa điều kiện</Button>
      ) : canWrite ? (
        <Link href="/cong-no-khach-hang/thu-tien/ghi-nhan">
          <Button type="primary" icon={<BankOutlined />}>Ghi nhận thu tiền</Button>
        </Link>
      ) : null}
    </Empty>
  );
}
