"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, UserRoundCheck } from "lucide-react";
import { ClassStartSessionSelect } from "@/components/class-start-session-field";

type WaitingAdmission = {
  id: number;
  studentName: string;
  studentCode: string;
  phone: string;
  courseName: string;
  status: string;
  tuitionStatus: "paid" | "unpaid" | null;
  classId: number | null;
};

type ClassOption = {
  id: number;
  code: string;
  name: string;
  courseName: string;
  teacherId: number | null;
  capacity: number;
  studentCount: number;
  status: string;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const wpConfig = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = wpConfig ? `${wpConfig.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const response = await fetch(endpoint, {
    ...init,
    headers: { "Content-Type": "application/json", ...(wpConfig ? { "X-WP-Nonce": wpConfig.nonce } : {}), ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý yêu cầu.");
  return body as T;
}

export default function ClassPlacementPanel({
  canAssign,
  teacherEmployeeId = null,
  onAssigned,
}: {
  canAssign: boolean;
  teacherEmployeeId?: number | null;
  onAssigned?: () => void | Promise<void>;
}) {
  const [admissions, setAdmissions] = useState<WaitingAdmission[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [startSessions, setStartSessions] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [admissionData, classData] = await Promise.all([
        request<{ admissions: WaitingAdmission[] }>("/api/admissions"),
        request<{ classes: ClassOption[] }>("/api/classes"),
      ]);
      const waiting = admissionData.admissions.filter(row => row.status === "waiting_class");
      setAdmissions(waiting);
      setClasses(classData.classes);
      setSelected(current => {
        const next = { ...current };
        for (const row of waiting) if (row.classId && !next[row.id]) next[row.id] = String(row.classId);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách chờ xếp lớp.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3200);
    return () => clearTimeout(timer);
  }, [message]);

  async function assign(row: WaitingAdmission) {
    const classId = Number(selected[row.id]);
    if (!classId) {
      setError("Chọn lớp học trước khi xếp lớp.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request("/api/admissions", {
        method: "PATCH",
        body: JSON.stringify({
          id: row.id,
          action: "assign_class",
          classId,
          startSessionNumber: Number(startSessions[row.id] || 1),
        }),
      });
      setMessage(`Đã xếp ${row.studentName} vào lớp từ buổi ${startSessions[row.id] || 1}.`);
      await reload();
      await onAssigned?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xếp lớp.");
    } finally {
      setBusy(false);
    }
  }

  function matchingClasses(courseName: string) {
    const key = courseName.trim().toLowerCase();
    return classes.filter(item => {
      if (item.status !== "active") return false;
      if (item.courseName.trim().toLowerCase() !== key) return false;
      if (item.studentCount >= item.capacity) return false;
      if (teacherEmployeeId && Number(item.teacherId) !== teacherEmployeeId) return false;
      return true;
    });
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#eee7ea] bg-white p-4 shadow-[0_6px_24px_rgba(61,25,39,.035)] sm:px-5">
        <h2 className="font-bold">Chờ xếp lớp</h2>
        <p className="mt-1 text-xs leading-5 text-[#96848d]">
          Học viên đã thu học phí, chờ vào lớp phù hợp khóa đăng ký.
          {teacherEmployeeId ? " Bạn chỉ thấy lớp do mình phụ trách." : ""}
        </p>
      </div>
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4">
          <div className="flex items-center gap-2">
            <UserRoundCheck size={17} className="text-[#871827]" />
            <h3 className="font-bold">Danh sách chờ xếp lớp</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{admissions.length} học viên</span>
            <button
              type="button"
              onClick={() => void reload()}
              aria-label="Tải lại danh sách chờ xếp lớp"
              className="grid size-9 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        </div>
        {error && (
          <div role="alert" className="border-b border-[#f0c6cc] bg-[#fff4f4] px-5 py-3 text-sm text-[#a23848]">
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="border-b border-[#d9eadf] bg-[#f1f8f3] px-5 py-3 text-sm text-[#347958]">
            {message}
          </div>
        )}
        {admissions.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]">
                <tr>
                  <th className="px-5 py-3">HỌC VIÊN</th>
                  <th className="px-4 py-3">KHÓA HỌC</th>
                  <th className="px-4 py-3">HỌC PHÍ</th>
                  {canAssign && <th className="px-4 py-3 text-right">XẾP LỚP</th>}
                </tr>
              </thead>
              <tbody>
                {admissions.map(row => {
                  const options = matchingClasses(row.courseName);
                  return (
                    <tr key={row.id} className="border-t border-[#f3edf0]">
                      <td className="px-5 py-3.5">
                        <span className="block font-semibold">{row.studentName}</span>
                        <span className="mt-0.5 block text-[11px] text-[#a18c95]">
                          {row.studentCode} · {row.phone || "Chưa có số điện thoại"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td>
                      <td className="px-4 py-3.5">
                        <span className="rounded-full bg-[#eaf5ee] px-2.5 py-1 text-[10px] font-semibold text-[#3b7959]">Đã thu</span>
                      </td>
                      {canAssign && (
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-end justify-end gap-2">
                            <select
                              aria-label={`Chọn lớp cho ${row.studentName}`}
                              value={selected[row.id] ?? ""}
                              onChange={event => setSelected(current => ({ ...current, [row.id]: event.target.value }))}
                              className="h-9 max-w-56 rounded-lg border border-[#e8dfe3] bg-white px-2 text-xs outline-none focus:border-[#c77682]"
                            >
                              <option value="">{options.length ? "Chọn lớp phù hợp" : "Không có lớp trống"}</option>
                              {options.map(item => (
                                <option key={item.id} value={item.id}>
                                  {item.code} · {item.name} ({item.studentCount}/{item.capacity})
                                </option>
                              ))}
                            </select>
                            {Number(selected[row.id]) > 0 && (
                              <ClassStartSessionSelect
                                compact
                                classId={Number(selected[row.id])}
                                value={startSessions[row.id] ?? ""}
                                onChange={value => setStartSessions(current => ({ ...current, [row.id]: value }))}
                              />
                            )}
                            <button
                              type="button"
                              disabled={busy || !selected[row.id]}
                              onClick={() => void assign(row)}
                              className="rounded-lg bg-[#871827] px-3 py-2 text-xs font-semibold leading-5 text-white disabled:opacity-50"
                            >
                              Xếp lớp
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid min-h-32 place-items-center p-6 text-center text-sm text-[#887780]">
            {loading ? "Đang tải danh sách…" : "Không có học viên đang chờ xếp lớp."}
          </div>
        )}
      </section>
    </div>
  );
}