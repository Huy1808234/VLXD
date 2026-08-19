import { ReactNode } from 'react'
import { createClient } from '../../supabase-clients/server'
import { ClientDashboardLayout } from '../../components/layout/Layout'
import { getUserRBAC } from '../../lib/rbac'
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Unknown'
  const userEmail = user?.email || 'Unknown'
  const rbac = await getUserRBAC()

  return (
    <ClientDashboardLayout displayName={displayName} userEmail={userEmail} rbac={rbac}>
      {children}
    </ClientDashboardLayout>
  )
}
