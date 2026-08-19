"use client";

import { useTransition } from "react";
import { Button, Form, Input, InputNumber, Select, message as antdMessage } from "antd";
import { SaveOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import { createReceivableCustomer } from "@/data/receivables/actions";
import type { ReceivableEmployee } from "@/data/receivables/actions";
import styles from "../ReceivablesWorkspace.module.css";

function friendlyActionError(message: string) {
  const rawSignals = ["schema cache", "does not exist", "duplicate key", "violates", "foreign key", "Could not find"];
  return rawSignals.some((signal) => message.includes(signal))
    ? "Không thể hoàn tất thao tác. Vui lòng kiểm tra dữ liệu hoặc thử lại."
    : message;
}

export function CustomerCreateForm({ employees }: { employees: ReceivableEmployee[] }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const [pending, startTransition] = useTransition();
  const employeeOptions = employees.map((employee) => ({
    value: employee.id,
    label: `${employee.employee_code} - ${employee.full_name}`,
  }));

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ customerType: "CONG_TRINH", creditLimit: 0, paymentTermDays: 0, status: "ACTIVE" }}
      onFinish={(values) => {
        startTransition(async () => {
          const result = await createReceivableCustomer(values);
          if (!result.success) {
            antdMessage.open({ type: "error", content: friendlyActionError(result.error) });
            return;
          }
          antdMessage.open({ type: "success", content: "Đã tạo khách hàng." });
          router.push("/cong-no-khach-hang");
          router.refresh();
        });
      }}
    >
      <div className={styles.formSurface}>
        <div className={styles.formGrid}>
          <Form.Item name="code" label="Mã khách"><Input placeholder="Tự sinh nếu bỏ trống" /></Form.Item>
          <Form.Item name="fullName" label="Tên khách hàng" rules={[{ required: true, message: "Nhập tên khách hàng." }]}><Input /></Form.Item>
          <Form.Item name="phone" label="Điện thoại"><Input /></Form.Item>
          <Form.Item name="taxCode" label="Mã số thuế"><Input /></Form.Item>
          <Form.Item name="customerType" label="Loại khách"><Select options={[{ value: "CONG_TRINH", label: "Công trình" }, { value: "VANG_LAI", label: "Vãng lai" }]} /></Form.Item>
          <Form.Item name="status" label="Trạng thái"><Select options={[{ value: "ACTIVE", label: "Đang hoạt động" }, { value: "NEEDS_REVIEW", label: "Cần rà soát" }, { value: "BLOCKED", label: "Đang bị chặn" }, { value: "INACTIVE", label: "Ngưng giao dịch" }]} /></Form.Item>
          {employeeOptions.length ? (
            <Form.Item name="salespersonId" label="Sales phụ trách">
              <Select allowClear showSearch optionFilterProp="label" options={employeeOptions} />
            </Form.Item>
          ) : null}
          <Form.Item name="creditLimit" label="Hạn mức công nợ"><InputNumber min={0} precision={0} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="paymentTermDays" label="Số ngày được nợ"><InputNumber min={0} precision={0} style={{ width: "100%" }} /></Form.Item>
        </div>
        <Form.Item name="address" label="Địa chỉ / công trình"><Input.TextArea rows={2} /></Form.Item>
      </div>
      <div className={styles.formFooter}>
        <Button onClick={() => router.push("/cong-no-khach-hang")}>Hủy</Button>
        <Button type="primary" icon={<SaveOutlined />} htmlType="submit" loading={pending}>Lưu khách hàng</Button>
      </div>
    </Form>
  );
}
