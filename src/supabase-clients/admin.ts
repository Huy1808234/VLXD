import 'server-only'
import { createClient } from '@supabase/supabase-js'

/** Server-only client for Supabase Auth administration. Never expose this key to the browser. */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !serviceRoleKey) {
    throw new Error('Thiếu SUPABASE_SERVICE_ROLE_KEY trên máy chủ. Không thể tạo tài khoản mới.')
  }

  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}
