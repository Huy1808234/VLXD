import { createClient } from '@/supabase-clients/server'

export type Permission = {
  module: string
  action: string
}

export type UserRBAC = {
  roleName: string
  permissions: Permission[]
} | null

type PermissionRelation = {
  permissions: {
    module_name: string
    action: string
  } | null
}

type RoleRelation = {
  name: string
  role_permissions: PermissionRelation[] | null
}

type ProfileRelation = {
  is_active: boolean
  roles: RoleRelation | RoleRelation[] | null
}

function singleRelation<T>(relation: T | T[] | null | undefined): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation ?? null
}

export async function getUserRBAC(): Promise<UserRBAC> {
  const supabase = await createClient()

  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError) {
    console.error('[RBAC] Cannot load authenticated user:', userError.message)
  }
  if (!user) return null

  const { data, error } = await supabase
    .from('user_profiles')
    .select(`
      is_active,
      roles (
        name,
        role_permissions (
          permissions (
            module_name,
            action
          )
        )
      )
    `)
    .eq('id', user.id)
    .single()

  if (error) {
    console.error('[RBAC] Cannot load user permissions:', error.message)
    return null
  }

  const profile = data as unknown as ProfileRelation | null
  const role = singleRelation(profile?.roles)
  if (!profile?.is_active || !role) return null

  const permissions = (role.role_permissions ?? [])
    .map(item => item.permissions)
    .filter((permission): permission is NonNullable<typeof permission> => Boolean(permission))
    .map(permission => ({
      module: permission.module_name,
      action: permission.action,
    }))

  return { roleName: role.name, permissions }
}

export function hasPermission(rbac: UserRBAC, module: string, action: string = 'READ'): boolean {
  if (!rbac) return false
  if (rbac.roleName === 'Admin') return true

  return rbac.permissions.some(permission =>
    permission.module === module &&
    (permission.action === action || (action === 'READ' && permission.action === 'WRITE'))
  )
}
