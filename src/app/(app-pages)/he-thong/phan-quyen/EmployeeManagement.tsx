'use client'

import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import type { Ref } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Form, Input, Modal, message as antdMessage } from 'antd'
import type { Employee } from './actions'
import { createEmployee, updateEmployee } from './actions'
import { EmployeeTable } from './EmployeeTable'
import { EmployeeToolbar, type EmployeeStatusFilter } from './EmployeeToolbar'
import styles from './RbacWorkspace.module.css'

export type EmployeeManagementHandle = {
  openCreate: () => void
}

type EmployeeForm = {
  employee_code: string
  full_name: string
  phone?: string
  email?: string
  department?: string
  position?: string
}

function toFormValues(employee?: Employee): EmployeeForm {
  return {
    employee_code: employee?.employee_code ?? '',
    full_name: employee?.full_name ?? '',
    phone: employee?.phone ?? '',
    email: employee?.email ?? '',
    department: employee?.department ?? '',
    position: employee?.position ?? '',
  }
}

function EmployeeManagementContent(
  { initialEmployees }: { initialEmployees: Employee[] },
  ref: Ref<EmployeeManagementHandle>,
) {
  const router = useRouter()
  const [employees, setEmployees] = useState(initialEmployees)
  const [keyword, setKeyword] = useState('')
  const [department, setDepartment] = useState('ALL')
  const [status, setStatus] = useState<EmployeeStatusFilter>('ALL')
  const [editing, setEditing] = useState<Employee | null | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const [form] = Form.useForm<EmployeeForm>()

  useImperativeHandle(ref, () => ({
    openCreate: () => setEditing(null),
  }))

  const departments = useMemo(() => {
    return Array.from(
      new Set(employees.map((employee) => employee.department?.trim()).filter((value): value is string => Boolean(value))),
    ).sort((a, b) => a.localeCompare(b, 'vi'))
  }, [employees])

  const filteredEmployees = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return employees.filter((employee) => {
      const matchesKeyword = !q || [employee.employee_code, employee.full_name, employee.email, employee.phone, employee.department, employee.position]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q))
      const matchesDepartment = department === 'ALL' || employee.department === department
      const matchesStatus = status === 'ALL' || employee.status === status
      return matchesKeyword && matchesDepartment && matchesStatus
    })
  }, [department, employees, keyword, status])

  const isFiltered = Boolean(keyword.trim()) || department !== 'ALL' || status !== 'ALL'

  useEffect(() => {
    if (editing !== undefined) {
      form.setFieldsValue(toFormValues(editing ?? undefined))
    }
  }, [editing, form])

  function open(employee?: Employee) {
    setEditing(employee ?? null)
  }

  async function submit(values: EmployeeForm) {
    setSaving(true)
    const result = editing
      ? await updateEmployee(editing.id, { ...values, status: editing.status })
      : await createEmployee(values)
    setSaving(false)

    if (!result.success) return antdMessage.open({ type: 'error', content: result.error })

    if (editing) {
      setEmployees(employees.map((employee) => employee.id === editing.id ? { ...employee, ...values } : employee))
    }

    setEditing(undefined)
    form.resetFields()
    antdMessage.open({ type: 'success', content: editing ? 'Đã cập nhật nhân viên.' : 'Đã tạo nhân viên.' })
    router.refresh()
  }

  async function toggleStatus(employee: Employee) {
    const nextStatus = employee.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    setSaving(true)
    const result = await updateEmployee(employee.id, { ...toFormValues(employee), status: nextStatus })
    setSaving(false)

    if (!result.success) return antdMessage.open({ type: 'error', content: result.error })
    setEmployees(employees.map((item) => item.id === employee.id ? { ...item, status: nextStatus } : item))
  }

  return (
    <div className={styles.panel}>
      <EmployeeToolbar
        keyword={keyword}
        department={department}
        status={status}
        departments={departments}
        onKeywordChange={setKeyword}
        onDepartmentChange={setDepartment}
        onStatusChange={setStatus}
        onCreate={() => open()}
      />

      <EmployeeTable
        employees={filteredEmployees}
        loading={saving}
        isFiltered={isFiltered}
        onCreate={() => open()}
        onEdit={open}
        onToggleStatus={toggleStatus}
      />

      <Modal
        title={editing ? 'Cập nhật nhân viên' : 'Thêm nhân viên'}
        open={editing !== undefined}
        onCancel={() => setEditing(undefined)}
        footer={null}
        forceRender
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={submit}>
          <Form.Item name="employee_code" label="Mã nhân viên" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="full_name" label="Họ tên" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="email" label="Email">
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="Số điện thoại">
            <Input />
          </Form.Item>
          <Form.Item name="department" label="Phòng ban">
            <Input />
          </Form.Item>
          <Form.Item name="position" label="Chức vụ">
            <Input />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={saving}>Lưu</Button>
        </Form>
      </Modal>
    </div>
  )
}

export const EmployeeManagement = forwardRef(EmployeeManagementContent)
