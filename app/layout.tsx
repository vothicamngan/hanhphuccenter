import "@/styles/center.css";
import type { Metadata } from "next";

import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: BRAND_NAME, description: `Hệ thống quản lý ${BRAND_NAME}` };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body>{children}</body></html>;
}
