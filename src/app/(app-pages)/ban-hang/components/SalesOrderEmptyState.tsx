import { Button, Empty } from "antd";
import { PlusOutlined } from "@ant-design/icons";
import Link from "next/link";

export function SalesOrderEmptyState({
  filtered,
  canCreate,
  onClear,
}: {
  filtered: boolean;
  canCreate: boolean;
  onClear?: () => void;
}) {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <div>
          <strong>{filtered ? "Không tìm thấy đơn bán hàng" : "Chưa có hồ sơ đơn bán hàng"}</strong>
          <div style={{ color: "#64748b", marginTop: 6 }}>
            {filtered ? "Thử xóa bớt điều kiện lọc hoặc tìm bằng mã đơn, khách hàng, số điện thoại." : "Tạo đơn đầu tiên để bắt đầu kiểm tra công nợ, giữ hàng và giao hàng."}
          </div>
        </div>
      }
    >
      {filtered ? (
        <Button onClick={onClear}>Xóa điều kiện</Button>
      ) : canCreate ? (
        <Link href="/ban-hang/tao-moi">
          <Button type="primary" icon={<PlusOutlined />}>Tạo đơn bán hàng</Button>
        </Link>
      ) : null}
    </Empty>
  );
}
