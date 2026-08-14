'use client'

import { useTransition } from 'react'
import { logout } from '../../data/auth/actions'
import { LogOut } from 'lucide-react'

export function LogoutButton() {
  const [isPending, startTransition] = useTransition()

  const handleLogout = () => {
    startTransition(async () => {
      await logout()
    })
  }

  return (
    <button
      onClick={handleLogout}
      disabled={isPending}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-red-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors disabled:opacity-60 cursor-pointer border border-red-200"
      title="Đăng xuất khỏi hệ thống"
      type="button"
    >
      <LogOut className="w-4 h-4" />
      <span>{isPending ? 'Đang thoát...' : 'Đăng xuất'}</span>
    </button>
  )
}
