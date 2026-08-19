"use client";

import { useState, useTransition } from "react";
import { Alert, Button, Checkbox, Form, Input, InputNumber, message as antdMessage, Modal, Select } from "antd";
import { SafetyCertificateOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import {
  assignCustomerSalesperson,
  updateCustomerCreditProfile,
} from "@/data/receivables/actions";
import type { Customer360Row, Customer360WorkspaceData } from "@/data/receivables/actions";
import { Customer360Filters } from "./components/Customer360Filters";
import { Customer360PageHeader } from "./components/Customer360PageHeader";
import { Customer360SummaryCards } from "./components/Customer360SummaryCards";
import { Customer360Table } from "./components/Customer360Table";
import styles from "./ReceivablesWorkspace.module.css";

type WriteResult = { success: true } | { success: false; error: string };

type Props = {
  data?: Customer360WorkspaceData;
  error?: { title: string; description: string; missingMigration?: boolean };
  capabilities: { canWrite: boolean; canCreateCustomer: boolean; canApprove: boolean; canViewSensitive?: boolean };
};

function friendlyActionError(message: string) {
  const rawSignals = ["schema cache", "does not exist", "duplicate key", "violates", "foreign key", "Could not find"];
  return rawSignals.some((signal) => message.includes(signal))
    ? "Không thể hoàn tất thao tác. Vui lòng kiểm tra dữ liệu hoặc thử lại."
    : message;
}

export function ReceivablesWorkspace({ data, error, capabilities }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [creditTarget, setCreditTarget] = useState<Customer360Row | null>(null);
  const [assignTarget, setAssignTarget] = useState<Customer360Row | null>(null);
  const [creditForm] = Form.useForm();
  const [assignForm] = Form.useForm();

  function runAction(action: () => Promise<WriteResult>, successText: string, close?: () => void) {
    startTransition(async () => {
      const result = await action();
      if (!result.success) {
        antdMessage.open({ type: "error", content: friendlyActionError(result.error) });
        return;
      }
      close?.();
      antdMessage.open({ type: "success", content: successText });
      router.refresh();
    });
  }

  function openCredit(customer: Customer360Row) {
    creditForm.setFieldsValue({
      customerId: customer.id,
      creditLimit: customer.credit_limit,
      paymentTermDays: customer.payment_term_days_effective,
      blocked: customer.blocked,
      note: "",
    });
    setCreditTarget(customer);
  }

  function openAssign(customer: Customer360Row) {
    assignForm.setFieldsValue({
      customerId: customer.id,
      salespersonId: customer.salesperson_id ?? undefined,
    });
    setAssignTarget(customer);
  }

  if (error) {
    return (
      <div className={styles.page}>
        <Alert
          type="error"
          showIcon
          title={error.title}
          description={
            <div>
              <div>{error.missingMigration ? "Database chưa sẵn sàng cho Customer 360." : "Không thể tải Customer 360 lúc này."}</div>
              <Button style={{ marginTop: 12 }} onClick={() => router.refresh()}>Retry</Button>
            </div>
          }
        />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className={styles.page}>
      <Customer360PageHeader canCreate={capabilities.canCreateCustomer} />
      <Customer360SummaryCards summary={data.summary} />
      <div className={styles.surface}>
        <Customer360Filters data={data} />
        <Customer360Table
          data={data}
          onPayment={(customer) => router.push(customer ? `/cong-no-khach-hang/thu-tien/ghi-nhan?customerId=${customer.id}` : "/cong-no-khach-hang/thu-tien/ghi-nhan")}
          onCredit={openCredit}
          onAssign={openAssign}
        />
      </div>

      <Modal title={`Hạn mức: ${creditTarget?.full_name ?? ""}`} open={Boolean(creditTarget)} onCancel={() => setCreditTarget(null)} footer={null} forceRender destroyOnHidden>
        <Form
          form={creditForm}
          layout="vertical"
          onFinish={(values) => runAction(() => updateCustomerCreditProfile(values), "Đã cập nhật hạn mức.", () => {
            setCreditTarget(null);
            creditForm.resetFields();
          })}
        >
          <Form.Item name="customerId" hidden><Input /></Form.Item>
          <Form.Item name="creditLimit" label="Hạn mức công nợ" rules={[{ required: true, message: "Nhập hạn mức." }]}><InputNumber min={0} precision={0} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="paymentTermDays" label="Số ngày được nợ" rules={[{ required: true, message: "Nhập số ngày được nợ." }]}><InputNumber min={0} precision={0} style={{ width: "100%" }} /></Form.Item>
          <Form.Item name="blocked" valuePropName="checked"><Checkbox>Chặn bán/ghi sổ hóa đơn mới</Checkbox></Form.Item>
          <Form.Item name="note" label="Lý do / ghi chú"><Input.TextArea rows={3} /></Form.Item>
          <div className={styles.formFooter}>
            <Button onClick={() => setCreditTarget(null)}>Hủy</Button>
            <Button type="primary" icon={<SafetyCertificateOutlined />} htmlType="submit" loading={pending}>Lưu hạn mức</Button>
          </div>
        </Form>
      </Modal>

      <Modal title={`Gán Sales phụ trách: ${assignTarget?.full_name ?? ""}`} open={Boolean(assignTarget)} onCancel={() => setAssignTarget(null)} footer={null} forceRender destroyOnHidden>
        <Form
          form={assignForm}
          layout="vertical"
          onFinish={(values) => runAction(() => assignCustomerSalesperson(values), "Đã cập nhật Sales phụ trách.", () => {
            setAssignTarget(null);
            assignForm.resetFields();
          })}
        >
          <Form.Item name="customerId" hidden><Input /></Form.Item>
          <Form.Item name="salespersonId" label="Sales phụ trách">
            <Select allowClear showSearch optionFilterProp="label" options={data.employees.map((employee) => ({ value: employee.id, label: `${employee.employee_code} - ${employee.full_name}` }))} />
          </Form.Item>
          <div className={styles.formFooter}>
            <Button onClick={() => setAssignTarget(null)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={pending}>Lưu phân công</Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
}
