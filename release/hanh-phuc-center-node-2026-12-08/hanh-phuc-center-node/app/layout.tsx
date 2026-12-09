import "@/styles/center.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Hạnh Phúc Center", description: "Quản lý trung tâm Hạnh Phúc" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi"><body>{children}</body></html>;
}
