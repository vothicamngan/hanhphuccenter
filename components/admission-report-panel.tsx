"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine, Calendar } from "lucide-react";

type Row = {
  id: number;
  receivedDate: string;
  studentCode: string;
  studentName: string;
  courseName: string;
  referrerName: string;
  status: string;
  paidAmount: number;
  paidInPeriod: number;
  remainingAmount: number;
  totalDue: number;
};

const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(Number(n) || 0)} ₫`;
const dmY = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");
const maskDate = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("/");
};
const toIsoDate = (value: string) => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return "";
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? `${match[3]}-${match[2]}-${match[1]}`
    : "";
};
const isoToDmY = (iso: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
};

function ReportDateField({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">
      {label}
      {hint ? <span className="font-normal text-[#96848d]">{hint}</span> : null}
      <span className="relative block">
        <input
          inputMode="numeric"
          autoComplete="off"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={value}
          onChange={e => onChange(maskDate(e.target.value))}
          className="h-10 w-full min-w-[9.5rem] rounded-lg border border-[#e8dfe3] bg-white px-3 pr-9 text-sm outline-none focus:border-[#c77682]"
        />
        <input
          type="date"
          tabIndex={-1}
          value={toIsoDate(value)}
          onChange={e => {
            const [year, month, day] = e.target.value.split("-");
            if (year && month && day) onChange(`${day}/${month}/${year}`);
          }}
          className="absolute right-0 top-0 size-10 opacity-0"
          aria-label={`Chọn ${label.toLowerCase()}`}
        />
        <Calendar size={16} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#806d76]" />
      </span>
    </label>
  );
}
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
  const todayIso = localToday();
  const [from, setFrom] = useState(() => isoToDmY(monthStart(todayIso)));
  const [to, setTo] = useState(() => isoToDmY(todayIso));
  const [applied, setApplied] = useState<{ from: string; to: string } | null>(() => ({ from: monthStart(todayIso), to: todayIso }));
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState({ count: 0, paidAmount: 0, paidInPeriod: 0, remainingAmount: 0 });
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
      setSummary({ count: 0, paidAmount: 0, paidInPeriod: 0, remainingAmount: 0 });
      setError(e instanceof Error ? e.message : "Không thể tải báo cáo.");
    }
  }, []);

  useEffect(() => {
    if (!applied) return;
    void load(applied);
  }, [applied, load]);

  function applyRange() {
    if (!from.trim() || !to.trim()) {
      setError("Nhập đủ từ ngày và đến ngày.");
      return;
    }
    const fromIso = toIsoDate(from);
    const toIso = toIsoDate(to);
    if (!fromIso || !toIso) {
      setError("Ngày phải theo định dạng dd/mm/yyyy và là ngày hợp lệ.");
      return;
    }
    if (fromIso > toIso) {
      setError("Từ ngày không được sau đến ngày.");
      return;
    }
    setError("");
    setApplied({ from: fromIso, to: toIso });
  }

  function exportCsv() {
    if (!applied || !rows.length) return;
    const lines: string[][] = [
      ["Báo cáo tiếp nhận", `${dmY(applied.from)} – ${dmY(applied.to)}`],
      ["Số hồ sơ", String(summary.count)],
      ["Tổng đã thu (lũy kế)", String(summary.paidAmount)],
      ["Đã thu trong kỳ (theo ngày thu)", String(summary.paidInPeriod)],
      ["Tổng còn lại", String(summary.remainingAmount)],
      [],
      ["Ngày tiếp nhận", "Mã HV", "Học viên", "Khóa học", "Người tiếp nhận", "Đã đóng (lũy kế)", "Đã thu trong kỳ", "Còn lại", "Tiến độ"],
      ...rows.map(row => [
        dmY(row.receivedDate),
        row.studentCode,
        row.studentName,
        row.courseName,
        row.referrerName,
        String(row.paidAmount),
        String(row.paidInPeriod ?? 0),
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
        <ReportDateField label="Từ ngày" hint="Ngày tiếp nhận · dd/mm/yyyy" value={from} onChange={setFrom} />
        <ReportDateField label="Đến ngày" hint="dd/mm/yyyy" value={to} onChange={setTo} />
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
        <>
        <p className="text-xs text-[#75646c]">
          Kỳ báo cáo (ngày tiếp nhận): <strong className="text-[#30232a]">{dmY(applied.from)} – {dmY(applied.to)}</strong>
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-2xl border border-[#eee7ea] bg-white px-4 py-3.5">
            <span className="text-xs font-medium text-[#806d76]">Số hồ sơ tiếp nhận</span>
            <strong className="mt-1 block text-2xl text-[#30232a]">{summary.count}</strong>
          </article>
          <article className="rounded-2xl border border-[#eee7ea] bg-[#edf7f0] px-4 py-3.5">
            <span className="text-xs font-medium text-[#5d9072]">Đã thu lũy kế (theo hồ sơ trong kỳ)</span>
            <strong className="mt-1 block text-2xl text-[#347958]">{money(summary.paidAmount)}</strong>
          </article>
          <article className="rounded-2xl border border-[#eee7ea] bg-[#e8f2fb] px-4 py-3.5">
            <span className="text-xs font-medium text-[#4a7394]">Đã thu trong kỳ (theo ngày thu)</span>
            <strong className="mt-1 block text-2xl text-[#2d5f87]">{money(summary.paidInPeriod)}</strong>
            <span className="mt-1 block text-[10px] leading-snug text-[#6a8aaa]">Ngày thu = cùng từ–đến ngày; chỉ thu của hồ sơ tiếp nhận trong kỳ — thường ≤ Tổng cộng ở Học phí → Báo cáo thu tiền</span>
          </article>
          <article className="rounded-2xl border border-[#eee7ea] bg-[#fff7ea] px-4 py-3.5">
            <span className="text-xs font-medium text-[#a5813e]">Còn lại (lũy kế)</span>
            <strong className="mt-1 block text-2xl text-[#9b6b17]">{money(summary.remainingAmount)}</strong>
          </article>
        </div>
        </>
      )}
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white">
        <header className="border-b border-[#f0eaed] px-5 py-4">
          <h2 className="font-bold">Chi tiết theo hồ sơ tiếp nhận</h2>
          <p className="mt-1 text-xs text-[#96848d]">
            Danh sách theo <strong>ngày tiếp nhận</strong> · Cột <strong>Đã đóng</strong> = đã thu lũy kế trên phiếu của đợt đăng ký · <strong>Còn lại</strong> = học phí phải thu sau giảm (phiếu đầu) trừ đã đóng · So với <strong>Báo cáo thu tiền</strong>: dùng ô xanh dương «Đã thu trong kỳ» với <em>cùng từ ngày–đến ngày</em> (vẫn có thể lệch nếu có thu học phí không qua hồ sơ trong danh sách).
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
                  <th className="px-4 py-3 text-right">THU TRONG KỲ</th>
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
                    <td className="px-4 py-3.5 text-right font-semibold text-[#2d5f87]">{money(row.paidInPeriod)}</td>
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