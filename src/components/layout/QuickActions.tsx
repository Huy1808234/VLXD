'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { buttonVariants } from '../ui/button';
import type { UserRBAC } from '../../lib/rbac';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';

export function QuickActions({ rbac }: { rbac: UserRBAC }) {
  const router = useRouter();

  const hasAccess = (moduleName: string) => {
    if (!rbac) return false;
    if (rbac.roleName === 'Admin') return true;
    return rbac.permissions.some((p) => p.module === moduleName && (p.action === 'WRITE' || p.action === 'ALL'));
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={buttonVariants({
          variant: 'default',
          size: 'sm',
          className: 'h-8 gap-1 bg-[#005daa] hover:bg-[#004b8a]',
        })}
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Tạo mới</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56" align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Tác vụ nhanh</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        
        {hasAccess('ORDERS') && (
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => router.push('/don-hang/new')}>
              Tạo đơn đặt hàng
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push('/bao-gia/new')}>
              Lập báo giá
            </DropdownMenuItem>
          </DropdownMenuGroup>
        )}
        
        {hasAccess('INVENTORY') && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => router.push('/nhap-kho/new')}>
                Lập phiếu nhập kho
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push('/chuyen-kho/new')}>
                Lập phiếu chuyển kho
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}

        {hasAccess('ACCOUNTING') && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => router.push('/so-quy/thu/new')}>
                Lập phiếu thu
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => router.push('/so-quy/chi/new')}>
                Lập phiếu chi
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
