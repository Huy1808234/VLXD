'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { createClient } from '@/supabase-clients/server'
import { createAdminClient } from '@/supabase-clients/admin'
import { getUserRBAC } from '@/lib/rbac'

export type Role = { id: string; name: string; description: string | null }
export type Permission = { id: string; module_name: string; action: string; description: string | null }
export type Assignment = { role_id: string; permission_id: string }
export type Employee = {
  id: string; employee_code: string; full_name: string; phone: string | null;
  email: string | null; department: string | null; position: string | null; status: 'ACTIVE' | 'INACTIVE'
}
export type ManagedUser = {
  id: string; full_name: string; role_id: string | null; is_active: boolean;
  roles: { name: string } | null; employees: Employee | null
}
type Result = { success: true } | { success: false; error: string }

const employeeSchema = z.object({
  employee_code: z.string().trim().min(1, 'Mã nhân viên là bắt buộc.').max(50),
  full_name: z.string().trim().min(2, 'Họ tên phải có ít nhất 2 ký tự.').max(120),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  email: z.string().trim().email('Email không hợp lệ.').optional().or(z.literal('')),
  department: z.string().trim().max(100).optional().or(z.literal('')),
  position: z.string().trim().max(100).optional().or(z.literal('')),
})

async function requireAdmin(): Promise<Result> {
  const rbac = await getUserRBAC()
  return rbac?.roleName === 'Admin'
    ? { success: true }
    : { success: false, error: 'Bạn không có quyền quản trị hệ thống.' }
}

function refresh() { revalidatePath('/he-thong/phan-quyen') }

export async function fetchRbacAdministration() {
  const authorization = await requireAdmin()
  if (!authorization.success) {
    return {
      authorized: false as const,
      users: [] as ManagedUser[],
      roles: [] as Role[],
      permissions: [] as Permission[],
      employees: [] as Employee[],
      assignments: [] as Assignment[],
    }
  }

  const supabase = await createClient()
  const [usersRes, rolesRes, permissionsRes, employeesRes, assignmentsRes] = await Promise.all([
    supabase.from('user_profiles').select('id, full_name, role_id, is_active, roles(name), employees(id, employee_code, full_name, phone, email, department, position, status)').order('full_name'),
    supabase.from('roles').select('id, name, description').order('name'),
    supabase.from('permissions').select('id, module_name, action, description').order('module_name').order('action'),
    supabase.from('employees').select('id, employee_code, full_name, phone, email, department, position, status').order('employee_code'),
    supabase.from('role_permissions').select('role_id, permission_id'),
  ])

  const error = usersRes.error || rolesRes.error || permissionsRes.error || employeesRes.error || assignmentsRes.error
  if (error) {
    return {
      authorized: true as const,
      error: error.message,
      users: [] as ManagedUser[],
      roles: [] as Role[],
      permissions: [] as Permission[],
      employees: [] as Employee[],
      assignments: [] as Assignment[],
    }
  }

  return {
    authorized: true as const,
    users: (usersRes.data ?? []).map((user) => ({
      ...user,
      roles: Array.isArray(user.roles) ? user.roles[0] ?? null : user.roles,
      employees: Array.isArray(user.employees) ? user.employees[0] ?? null : user.employees,
    })) as unknown as ManagedUser[],
    roles: (rolesRes.data ?? []) as Role[],
    permissions: (permissionsRes.data ?? []) as Permission[],
    employees: (employeesRes.data ?? []) as Employee[],
    assignments: assignmentsRes.data ?? [],
  }
}

export async function createEmployee(input: z.infer<typeof employeeSchema>): Promise<Result> {
  const authorization = await requireAdmin(); if (!authorization.success) return authorization
  const parsed = employeeSchema.safeParse(input); if (!parsed.success) return { success: false, error: parsed.error.issues[0].message }
  const supabase = await createClient()
  const { error } = await supabase.from('employees').insert({ ...parsed.data, phone: parsed.data.phone || null, email: parsed.data.email || null, department: parsed.data.department || null, position: parsed.data.position || null })
  if (error) return { success: false, error: error.message }
  refresh(); return { success: true }
}

export async function updateEmployee(id: string, input: z.infer<typeof employeeSchema> & { status: 'ACTIVE' | 'INACTIVE' }): Promise<Result> {
  const authorization = await requireAdmin(); if (!authorization.success) return authorization
  const parsed = employeeSchema.safeParse(input); if (!parsed.success) return { success: false, error: parsed.error.issues[0].message }
  const supabase = await createClient()
  const { error } = await supabase.from('employees').update({ ...parsed.data, phone: parsed.data.phone || null, email: parsed.data.email || null, department: parsed.data.department || null, position: parsed.data.position || null, status: input.status }).eq('id', id)
  if (error) return { success: false, error: error.message }
  refresh(); return { success: true }
}

export async function updateUserRole(userId: string, roleId: string | null): Promise<Result> {
  const authorization = await requireAdmin(); if (!authorization.success) return authorization
  const supabase = await createClient()
  const { error } = await supabase.from('user_profiles').update({ role_id: roleId }).eq('id', userId)
  if (error) return { success: false, error: error.message }
  refresh(); return { success: true }
}

export async function setUserActive(userId: string, isActive: boolean): Promise<Result> {
  const authorization = await requireAdmin(); if (!authorization.success) return authorization
  const supabase = await createClient()
  const { error } = await supabase.from('user_profiles').update({ is_active: isActive }).eq('id', userId)
  if (error) return { success: false, error: error.message }
  refresh(); return { success: true }
}

export async function createUserAccount(input: { employeeId: string; roleId: string; email: string; password: string }): Promise<Result> {
  const authorization = await requireAdmin(); if (!authorization.success) return authorization
  const schema = z.object({ employeeId: z.string().uuid(), roleId: z.string().uuid(), email: z.string().trim().email(), password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự.') })
  const parsed = schema.safeParse(input); if (!parsed.success) return { success: false, error: parsed.error.issues[0].message }
  const supabase = await createClient()
  const { data: employee, error: employeeError } = await supabase.from('employees').select('id, full_name, status').eq('id', parsed.data.employeeId).single()
  if (employeeError || !employee || employee.status !== 'ACTIVE') return { success: false, error: 'Nhân viên không tồn tại hoặc đã ngừng hoạt động.' }

  try {
    const admin = createAdminClient()
    const { data, error } = await admin.auth.admin.createUser({ email: parsed.data.email, password: parsed.data.password, email_confirm: true, user_metadata: { full_name: employee.full_name } })
    if (error || !data.user) return { success: false, error: error?.message ?? 'Không thể tạo tài khoản.' }
    const { error: profileError } = await admin.from('user_profiles').update({ full_name: employee.full_name, employee_id: employee.id, role_id: parsed.data.roleId, is_active: true }).eq('id', data.user.id)
    if (profileError) {
      await admin.auth.admin.deleteUser(data.user.id)
      return { success: false, error: profileError.message }
    }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Không thể tạo tài khoản.' }
  }
  refresh(); return { success: true }
}

export async function createRole(input: { name: string; description?: string }): Promise<Result> {
  const authorization = await requireAdmin(); if (!authorization.success) return authorization
  const parsed = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(250).optional() }).safeParse(input)
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message }
  const supabase = await createClient()
  const { error } = await supabase.from('roles').insert({ name: parsed.data.name, description: parsed.data.description || null })
  if (error) return { success: false, error: error.message }
  refresh(); return { success: true }
}

export async function saveRolePermissions(roleId: string, permissionIds: string[]): Promise<Result> {
  const authorization = await requireAdmin(); if (!authorization.success) return authorization
  if (!z.string().uuid().safeParse(roleId).success || permissionIds.some(id => !z.string().uuid().safeParse(id).success)) return { success: false, error: 'Dữ liệu quyền không hợp lệ.' }
  const supabase = await createClient()
  const { error: deleteError } = await supabase.from('role_permissions').delete().eq('role_id', roleId)
  if (deleteError) return { success: false, error: deleteError.message }
  if (permissionIds.length) {
    const { error } = await supabase.from('role_permissions').insert(permissionIds.map(permission_id => ({ role_id: roleId, permission_id })))
    if (error) return { success: false, error: error.message }
  }
  refresh(); return { success: true }
}
