"use client";

import { useCallback, useEffect, useState } from "react";
import { Headphones, RefreshCw } from "lucide-react";
import { EntranceTestModal } from "@/components/entrance-test-modal";

type WaitingAdmission = {
  id: number;
  studentId: number;
  studentName: string;
  studentCode: string;
  phone: string;
  guardianName: string;
  courseId: number;
  courseName: string;
  status: string;
  createdAt: string;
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

export default function WaitingTestPanel({
  canRunTest,
  canSkipTest,
  onUpdated,
}: {
  canRunTest: boolean;
  canSkipTest: boolean;
  onUpdated?: () => void | Promise<void>;
}) {
  const [admissions, setAdmissions] = useState<WaitingAdmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [testRow, setTestRow] = useState<WaitingAdmission | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await request<{ admissions: WaitingAdmission[] }>("/api/admissions");
      setAdmissions(data.admissions.filter(row => row.status === "waiting_test"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách chờ test.");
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

  async function markTested(row: WaitingAdmission) {
    setBusy(true);
    setError("");
    try {
      await request("/api/admissions", { method: "PATCH", body: JSON.stringify({ id: row.id, action: "tested" }) });
      setMessage(`Đã chuyển ${row.studentName} sang bước thu học phí.`);
      await reload();
      await onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#eee7ea] bg-white p-4 shadow-[0_6px_24px_rgba(61,25,39,.035)] sm:px-5">
        <h2 className="font-bold">Danh sách chờ test đầu vào</h2>
        <p className="mt-1 text-xs leading-5 text-[#96848d]">Học viên đã tiếp nhận, chờ làm hoặc hoàn tất test đầu vào.</p>
      </div>
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4">
          <div className="flex items-center gap-2">
            <Headphones size={17} className="text-[#871827]" />
            <h3 className="font-bold">Chờ test</h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#eef2f7] px-3 py-1 text-xs font-semibold text-[#53657c]">{admissions.length} hồ sơ</span>
            <button
              type="button"
              onClick={() => void reload()}
              aria-label="Tải lại danh sách chờ test"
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
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]">
                <tr>
                  <th className="px-5 py-3">HỌC VIÊN</th>
                  <th className="px-4 py-3">KHÓA ĐĂNG KÝ</th>
                  <th className="px-4 py-3">TIẾP NHẬN</th>
                  <th className="px-4 py-3 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody>
                {admissions.map(row => (
                  <tr key={row.id} className="border-t border-[#f3edf0]">
                    <td className="px-5 py-3.5">
                      <span className="block font-semibold">{row.studentName}</span>
                      <span className="mt-0.5 block text-[11px] text-[#a18c95]">
                        {row.studentCode} · {row.phone || "Chưa có SĐT"}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td>
                    <td className="px-4 py-3.5 text-[11px] text-[#887780]">
                      {row.createdAt ? new Date(row.createdAt).toLocaleDateString("vi-VN") : "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap justify-end gap-2">
                        {canRunTest && (
                          <button
                            type="button"
                            onClick={() => setTestRow(row)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#871827] px-3 py-2 text-xs font-semibold leading-5 text-white"
                          >
                            <Headphones size={13} />
                            Làm test
                          </button>
                        )}
                        {canSkipTest && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void markTested(row)}
                            className="rounded-lg bg-[#f7e8eb] px-3 py-2 text-xs font-semibold leading-5 text-[#871827] disabled:opacity-50"
                          >
                            Bỏ qua test
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid min-h-32 place-items-center p-6 text-center text-sm text-[#887780]">
            {loading ? "Đang tải danh sách…" : "Không có học viên đang chờ test đầu vào."}
          </div>
        )}
      </section>
      {testRow && (
        <EntranceTestModal
          admissionId={testRow.id}
          studentName={testRow.studentName}
          courseName={testRow.courseName}
          canManage={canRunTest}
          onClose={() => setTestRow(null)}
          onDone={() => {
            setTestRow(null);
            setMessage("Đã hoàn tất test. Hồ sơ chuyển sang thu học phí.");
            void reload();
            void onUpdated?.();
          }}
        />
      )}
    </div>
  );
}