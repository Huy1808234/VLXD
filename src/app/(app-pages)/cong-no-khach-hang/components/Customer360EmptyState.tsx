import { Button, Empty } from "antd";
import { UserAddOutlined } from "@ant-design/icons";
import Link from "next/link";

export function Customer360EmptyState({
  filtered,
  canCreate,
  onCreate,
  onClear,
}: {
  filtered: boolean;
  canCreate: boolean;
  onCreate?: () => void;
  onClear: () => void;
}) {
  return (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        <div>
          <strong>{filtered ? "Không tìm thấy khách hàng" : "Chưa có khách hàng"}</strong>
          <div style={{ color: "#64748b", marginTop: 6 }}>
            {filtered ? "Thử xóa điều kiện lọc hoặc tìm bằng mã khách, số điện thoại, mã hóa đơn." : "Thêm khách hàng đầu tiên để theo dõi công nợ, ứng trước và lịch sử thanh toán."}
          </div>
        </div>
      }
    >
      {filtered ? <Button onClick={onClear}>Xóa điều kiện</Button> : canCreate ? (
        <Link href="/cong-no-khach-hang/them-moi">
          <Button type="primary" icon={<UserAddOutlined />} onClick={onCreate}>Thêm khách hàng</Button>
        </Link>
      ) : null}
    </Empty>
  );
}
