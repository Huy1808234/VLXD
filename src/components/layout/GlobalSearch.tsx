'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '../ui/button';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '../ui/command';

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  const runCommand = (command: () => void) => {
    setOpen(false);
    command();
  };

  return (
    <>
      <Button
        variant="outline"
        className="relative h-8 w-full justify-start rounded-[0.5rem] bg-muted/50 text-sm font-normal text-muted-foreground shadow-none sm:pr-12 md:w-40 lg:w-64"
        onClick={() => setOpen(true)}
      >
        <span className="hidden lg:inline-flex">Tìm kiếm...</span>
        <span className="inline-flex lg:hidden">Search...</span>
        <kbd className="pointer-events-none absolute right-[0.3rem] top-[0.3rem] hidden h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium opacity-100 sm:flex">
          <span className="text-xs">⌘</span>K
        </kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Tìm mã đơn hàng, tên khách hàng..." />
        <CommandList>
          <CommandEmpty>Không tìm thấy kết quả nào.</CommandEmpty>
          <CommandGroup heading="Kinh doanh">
            <CommandItem onSelect={() => runCommand(() => router.push('/don-hang/new'))}>
              Tạo đơn đặt hàng
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => router.push('/khach-hang'))}>
              Danh sách khách hàng
            </CommandItem>
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Dữ liệu mẫu (Mock)">
            <CommandItem onSelect={() => runCommand(() => router.push('/don-hang/DH001'))}>
              Đơn hàng DH001
            </CommandItem>
            <CommandItem onSelect={() => runCommand(() => router.push('/khach-hang/KH099'))}>
              Khách hàng Nguyễn Văn A
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
