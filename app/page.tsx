import CenterApp from "@/components/center-app";
import { BRAND_NAME, BRAND_NAME_UPPER } from "@/lib/brand";
import { getCenterAccess } from "@/lib/center-api";
import { getGoogleConfig } from "@/lib/google-auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let configured = true;
  try { getGoogleConfig(); } catch { configured = false; }
  const { access, error } = await getCenterAccess();

  if (access) return <CenterApp userName={access.user.displayName} userEmail={access.user.email} role={access.role} permissions={access.permissions} employeeId={access.employeeId} signOutHref="/api/auth/logout" />;

  return <main className="grid min-h-screen place-items-center bg-[#f8f5f6] p-6">
    <section className="w-full max-w-md rounded-3xl border border-[#eee3e8] bg-white p-8 text-center shadow-xl sm:p-10">
      <img src="/logo-mark.png" alt={BRAND_NAME} className="mx-auto mb-5 size-16 object-contain" />
      <p className="text-xs font-bold tracking-[.16em] text-[#a64c59]">{BRAND_NAME_UPPER}</p>
      <h1 className="mt-2 text-2xl font-bold text-[#281a20]">Đăng nhập hệ thống</h1>
      <p className="mt-3 text-sm leading-6 text-[#76656d]">{configured ? error : "Cần cấu hình Google OAuth để đăng nhập."}</p>
      {configured && <a href="/api/auth/google" className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#871827] px-5 text-sm font-semibold text-white hover:bg-[#6f1420]">Tiếp tục với Google</a>}
      {!configured && <p className="mt-5 rounded-xl bg-[#fbf4f6] p-4 text-left text-xs leading-5 text-[#805056]">Thiết lập GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI và SESSION_SECRET trong `.env.local`, sau đó khởi động lại ứng dụng.</p>}
    </section>
  </main>;
}
