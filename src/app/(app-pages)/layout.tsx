import { ReactNode } from 'react'
import { createClient } from '../../supabase-clients/server'
import { ClientDashboardLayout } from '../../components/layout/Layout'

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Uknown'
  const userEmail = user?.email || 'Unknown'

  return (
    <ClientDashboardLayout displayName={displayName} userEmail={userEmail}>
      {children}
    </ClientDashboardLayout>
  )
}
