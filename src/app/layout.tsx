import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VLXD Thống Nhất ERP",
  description: "Hệ thống quản lý vật liệu xây dựng Thống Nhất",
};

import { AntdRegistry } from '@ant-design/nextjs-registry';

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <AntdRegistry>{children}</AntdRegistry>
      </body>
    </html>
  );
}
