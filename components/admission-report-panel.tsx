"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine } from "lucide-react";

type Row = {
  id: number;
  receivedDate: string;
  studentCode: string;
  studentName: string;
  courseName: string;
  referrerName: string;
  status: string;
  paidAmount: number;
  remainingAmount: number;
  totalDue: number;
};

const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(Number(n) || 0)} ₫`;
const dmY = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");
const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
const statusLabel: Record<string, string> = {
  waiting_test: "Chờ test đầu vào",
  waiting_payment: "Chờ thu học phí",
  waiting_class: "Chờ xếp lớp",
  assigned: "Đã xếp lớp",
};

const localToday = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};
const monthStart = (today: string) => `${today.slice(0, 7)}-01`;

async function request<T>(url: string): Promise<T> {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? `${config.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const response = await fetch(endpoint, { headers: config ? { "X-WP-Nonce": config.nonce } : {}, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể tải báo cáo tiếp nhận.");
  return body as T;
}

export default function AdmissionReportPanel() {
  const today = localToday();
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(() => ({ from: monthStart(today), to: today }));
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState({ count: 0, paidAmount: 0, remainingAmount: 0 });
  const [error, setError] = useState("");

  const load = useCallback(async (range: { from: string; to: string }) => {
    try {
      const data = await request<{ admissions: Row[]; summary: typeof summary }>(
        `/api/reports/admissions?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`,
      );
      setRows(data.admissions);
      setSummary(data.summary);
      setError("");
    } catch (e) {
      setRows([]);
      setSummary({ count: 0, paidAmount: 0, remainingAmount: 0 });
      setError(e instanceof Error ? e.message : "Không thể tải báo cáo.");
    }
  }, []);

  useEffect(() => {
    if (!applied) return;
    void load(applied);
  }, [applied, load]);

  function applyRange() {
    if (!from || !to) {
      setError("Chọn đủ từ ngày và đến ngày.");
      return;
    }
    if (from > to) {
      setError("Từ ngày không được sau đến ngày.");
      return;
    }
    setError("");
    setApplied({ from, to });
  }

  function exportCsv() {
    if (!applied || !rows.length) return;
    const lines: string[][] = [
      ["Báo cáo tiếp nhận", `${dmY(applied.from)} – ${dmY(applied.to)}`],
      ["Số hồ sơ", String(summary.count)],
      ["Tổng đã đóng", String(summary.paidAmount)],
      ["Tổng còn lại", String(summary.remainingAmount)],
      [],
      ["Ngày tiếp nhận", "Mã HV", "Học viên", "Khóa học", "Người tiếp nhận", "Đã đóng", "Còn lại", "Tiến độ"],
      ...rows.map(row => [
        dmY(row.receivedDate),
        row.studentCode,
        row.studentName,
        row.courseName,
        row.referrerName,
        String(row.paidAmount),
        String(row.remainingAmount),
        statusLabel[row.status] ?? row.status,
      ]),
    ];
    const csv = "\uFEFF" + lines.map(line => line.map(csvCell).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `bao-cao-tiep-nhan-${applied.from}_${applied.to}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">
          Từ ngày (ngày tiếp nhận)
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="h-10 rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm" />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">
          Đến ngày
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="h-10 rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm" />
        </label>
        <button type="button" onClick={applyRange} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white hover:bg-[#6b111e]">
          Xem báo cáo
        </button>
        <button
          type="button"
          onClick={exportCsv}
          disabled={!applied || !rows.length}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#eadfe4] px-4 text-xs font-semibold text-[#6f5360] hover:bg-[#fbf7f9] disabled:opacity-40"
        >
          <ArrowDownToLine size={15} /> Xuất CSV
        </button>
      </div>
      {applied && (
        <div className="grid gap-3 sm:grid-cols-3">
          <article className="rounded-2xl border border-[#eee7ea] bg-white px-4 py-3.5">
            <span className="text-xs font-medium text-[#806d76]">Số hồ sơ tiếp nhận</span>
            <strong className="mt-1 block text-2xl text-[#30232a]">{summary.count}</strong>
          </article>
          <article className="rounded-2xl border border-[#eee7ea] bg-[#edf7f0] px-4 py-3.5">
            <span className="text-xs font-medium text-[#5d9072]">Tổng đã đóng</span>
            <strong className="mt-1 block text-2xl text-[#347958]">{money(summary.paidAmount)}</strong>
          </article>
          <article className="rounded-2xl border border-[#eee7ea] bg-[#fff7ea] px-4 py-3.5">
            <span className="text-xs font-medium text-[#a5813e]">Tổng còn lại</span>
            <strong className="mt-1 block text-2xl text-[#9b6b17]">{money(summary.remainingAmount)}</strong>
          </article>
        </div>
      )}
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white">
        <header className="border-b border-[#f0eaed] px-5 py-4">
          <h2 className="font-bold">Chi tiết theo hồ sơ tiếp nhận</h2>
          <p className="mt-1 text-xs text-[#96848d]">
            Lọc theo <strong>ngày tiếp nhận</strong> (không theo ngày thu tiền) · Đã đóng = tổng đã thu trên các phiếu học phí của đợt đăng ký này (kể cả thu một phần) · Còn lại = tổng phải thu trên các phiếu trừ đã đóng · Khác với <strong>Báo cáo thu tiền</strong> ở mục Học phí (lọc theo ngày thu).
          </p>
        </header>
        {!applied ? (
          <p className="p-8 text-center text-sm text-[#887780]">Chọn khoảng ngày và bấm Xem báo cáo.</p>
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]">
                <tr>
                  <th className="px-5 py-3">NGÀY TIẾP NHẬN</th>
                  <th className="px-4 py-3">HỌC VIÊN</th>
                  <th className="px-4 py-3">KHÓA ĐĂNG KÝ</th>
                  <th className="px-4 py-3">NGƯỜI TIẾP NHẬN</th>
                  <th className="px-4 py-3 text-right">ĐÃ ĐÓNG</th>
                  <th className="px-4 py-3 text-right">CÒN LẠI</th>
                  <th className="px-4 py-3">TIẾN ĐỘ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.id} className="border-t border-[#f3edf0] align-middle">
                    <td className="px-5 py-3.5 text-xs text-[#5b4650]">{dmY(row.receivedDate)}</td>
                    <td className="px-4 py-3.5">
                      <span className="block font-semibold text-[#30232a]">{row.studentName}</span>
                      <span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.studentCode}</span>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-[#5b4650]">{row.courseName}</td>
                    <td className="px-4 py-3.5 text-xs text-[#5b4650]">{row.referrerName}</td>
                    <td className="px-4 py-3.5 text-right font-semibold text-[#347958]">{money(row.paidAmount)}</td>
                    <td className="px-4 py-3.5 text-right font-semibold text-[#9b6b17]">{money(row.remainingAmount)}</td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-full bg-[#f8e8eb] px-2.5 py-1 text-[10px] font-semibold text-[#871827]">
                        {statusLabel[row.status] ?? row.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-sm text-[#887780]">Không có hồ sơ tiếp nhận trong khoảng ngày đã chọn.</p>
        )}
      </section>
    </div>
  );
}