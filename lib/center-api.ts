import { execute, row } from "@/db";
import { getGoogleUser, type GoogleUser } from "@/lib/google-auth";
import { defaultRolePermissions, normalizePermissions, type PermissionKey } from "@/lib/permissions";

export type CenterRole = string;
export type CenterAccess = { user: GoogleUser; role: CenterRole; employeeId: number | null; permissions: PermissionKey[] };
type CenterUserRow = { email: string; role: CenterRole; employeeId: number | null; status: "active" | "inactive" };

export async function getCenterAccess(): Promise<{ access: CenterAccess | null; error: string | null }> {
  const user = await getGoogleUser();
  if (!user) return { access: null, error: "Vui lòng đăng nhập bằng Google để sử dụng hệ thống." };

  const adminEmail = process.env.CENTER_ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail && user.email === adminEmail) {
    await execute("INSERT INTO center_users (email, full_name, role, status) VALUES (?, ?, 'admin', 'active') ON DUPLICATE KEY UPDATE role = 'admin', status = 'active'", [user.email, user.displayName]);
  }

  const account = await row<CenterUserRow & { fullName: string }>("SELECT email, full_name AS fullName, role, employee_id AS employeeId, status FROM center_users WHERE email = ? LIMIT 1", [user.email]);
  if (!account || account.status !== "active") return { access: null, error: "Tài khoản Google chưa được cấp quyền hoặc đã bị khóa." };
  if (account.role === "teacher" && !account.employeeId) return { access: null, error: "Tài khoản giáo viên chưa được liên kết với hồ sơ nhân sự." };
  const configured = await row<{ permissionsJson: string | PermissionKey[] }>("SELECT permissions_json AS permissionsJson FROM center_role_permissions WHERE role=? LIMIT 1", [account.role]);
  const saved = typeof configured?.permissionsJson === "string" ? JSON.parse(configured.permissionsJson) : configured?.permissionsJson;
  const fallback = defaultRolePermissions[account.role as keyof typeof defaultRolePermissions] ?? [];
  const permissions = account.role === "admin" ? defaultRolePermissions.admin : normalizePermissions(saved, fallback);
  const displayName = account.fullName?.trim() || user.displayName;
  return { access: { user: { ...user, displayName }, role: account.role, employeeId: account.employeeId ? Number(account.employeeId) : null, permissions }, error: null };
}

export async function accessFor(request: Request, roles?: CenterRole[]): Promise<CenterAccess | Response> {
  const origin = request.headers.get("origin");
  const allowedOrigins = new Set([new URL(request.url).origin]);
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim();
  if (redirectUri) {
    try {
      allowedOrigins.add(new URL(redirectUri).origin);
    } catch {
      // Ignore an invalid optional redirect URI; Google OAuth config validates it separately.
    }
  }
  if (origin && !allowedOrigins.has(origin)) return Response.json({ error: "Yêu cầu không hợp lệ." }, { status: 403 });
  const { access, error } = await getCenterAccess();
  if (!access) return Response.json({ error }, { status: error?.startsWith("Vui lòng đăng nhập") ? 401 : 403 });
  if (roles && !roles.includes(access.role)) return Response.json({ error: "Bạn không có quyền thực hiện thao tác này." }, { status: 403 });
  return access;
}

export const isAccessResponse = (value: CenterAccess | Response): value is Response => value instanceof Response;

export function dateInVietnam(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function text(value: unknown, fallback = ""): string {
  return String(value ?? fallback).trim().slice(0, 2000);
}

export async function employeeName(id: number): Promise<string | null> {
  const found = await row<{ full_name: string }>("SELECT full_name FROM employees WHERE id = ? LIMIT 1", [id]);
  return found?.full_name ?? null;
}

export async function nextCode(sequenceTable: "student_code_sequence" | "employee_code_sequence", prefix: "HV" | "NV"): Promise<string> {
  const { insertId } = await execute(`INSERT INTO ${sequenceTable} () VALUES ()`);
  return `${prefix}-${String(insertId).padStart(6, "0")}`;
}
