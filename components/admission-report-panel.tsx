"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, FileSpreadsheet, Printer } from "lucide-react";

type Row = {
  id: number;
  receivedDate: string;
  studentCode: string;
  studentName: string;
  studentPhone: string;
  courseName: string;
  referrerName: string;
  status: string;
  paidAmount: number;
  remainingAmount: number;
  totalDue: number;
};

const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(Number(n) || 0)} ₫`;
const moneyPlain = (n: number) => String(Number(n) || 0);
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
  const [summary, setSummary] = useState({ count: 0, paidAmount: 0, totalDue: 0, remainingAmount: 0 });
  const [error, setError] = useState("");
  const [exportBusy, setExportBusy] = useState(false);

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
      setSummary({ count: 0, paidAmount: 0, totalDue: 0, remainingAmount: 0 });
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

  type ReportPayload = { admissions: Row[]; summary: typeof summary; from: string; to: string };

  async function fetchReportForExport(): Promise<ReportPayload | null> {
    if (!from.trim() || !to.trim()) {
      setError("Nhập đủ từ ngày và đến ngày.");
      return null;
    }
    const fromIso = toIsoDate(from);
    const toIso = toIsoDate(to);
    if (!fromIso || !toIso) {
      setError("Ngày phải theo định dạng dd/mm/yyyy và là ngày hợp lệ.");
      return null;
    }
    if (fromIso > toIso) {
      setError("Từ ngày không được sau đến ngày.");
      return null;
    }
    if (applied?.from === fromIso && applied.to === toIso) {
      return { admissions: rows, summary, from: fromIso, to: toIso };
    }
    return request<ReportPayload>(`/api/reports/admissions?from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`);
  }

  function downloadCsv(filename: string, lines: string[][]) {
    const csv = "\uFEFF" + lines.map(line => line.map(csvCell).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function detailTableLines(data: ReportPayload) {
    const header = [
      "STT", "Mã hồ sơ", "Ngày tiếp nhận", "Mã học viên", "Học viên", "Điện thoại", "Khóa học",
      "Người tiếp nhận", "Phải thu (sau giảm)", "Đã đóng", "Còn lại", "Tiến độ",
    ];
    const body = data.admissions.map((row, index) => [
      String(index + 1),
      `TN-${String(row.id).padStart(5, "0")}`,
      dmY(row.receivedDate),
      row.studentCode,
      row.studentName,
      row.studentPhone || "",
      row.courseName,
      row.referrerName,
      moneyPlain(row.totalDue),
      moneyPlain(row.paidAmount),
      moneyPlain(row.remainingAmount),
      statusLabel[row.status] ?? row.status,
    ]);
    return { header, body, data };
  }

  async function exportDetailLedgerCsv() {
    setExportBusy(true);
    setError("");
    try {
      const data = await fetchReportForExport();
      if (!data) return;
      const { header, body } = detailTableLines(data);
      const lines: string[][] = [
        ["BẢNG KÊ TIẾP NHẬN CHI TIẾT"],
        ["Từ ngày", dmY(data.from), "Đến ngày", dmY(data.to)],
        ["Số hồ sơ", String(data.summary.count), "Tổng phải thu (sau giảm)", moneyPlain(data.summary.totalDue)],
        ["Tổng đã đóng", moneyPlain(data.summary.paidAmount), "Tổng còn lại", moneyPlain(data.summary.remainingAmount)],
        [],
        header,
        ...body,
        [],
        ["", "", "", "", "", "", "", "TỔNG CỘNG", moneyPlain(data.summary.totalDue), moneyPlain(data.summary.paidAmount), moneyPlain(data.summary.remainingAmount), ""],
      ];
      downloadCsv(`bang-ke-tiep-nhan-chi-tiet-${data.from}_${data.to}.csv`, lines);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xuất được bảng kê.");
    } finally {
      setExportBusy(false);
    }
  }

  async function printDetailLedger() {
    setExportBusy(true);
    setError("");
    try {
      const data = await fetchReportForExport();
      if (!data) return;
      const { header, body } = detailTableLines(data);
      const popup = window.open("", "_blank", "width=1100,height=800");
      if (!popup) {
        setError("Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up.");
        return;
      }
      const escape = (v: string) => v.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
      const th = header.map(c => `<th>${escape(c)}</th>`).join("");
      const tr = body.map(cols =>
        `<tr>${cols.map((c, i) => `<td${i >= 8 && i <= 10 ? ' class="num"' : ""}>${i >= 8 && i <= 10 ? escape(money(Number(c) || 0)) : escape(c)}</td>`).join("")}</tr>`,
      ).join("");
      popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Bảng kê tiếp nhận</title><style>
        body{font:13px Arial,sans-serif;color:#30232a;margin:24px}
        h1{font-size:18px;color:#871827;margin:0 0 4px;text-align:center}
        .sub{text-align:center;color:#75646c;margin:0 0 16px}
        .meta{display:flex;justify-content:space-between;gap:12px;margin-bottom:14px;font-size:12px}
        table{width:100%;border-collapse:collapse}
        th,td{border:1px solid #d8cdd1;padding:6px 8px;text-align:left;vertical-align:top}
        th{background:#f8f1f3;font-size:11px}
        td.num{text-align:right;white-space:nowrap}
        tfoot td{font-weight:bold;background:#fcfafb}
        .print{margin:20px auto;display:block;padding:10px 18px;background:#871827;color:#fff;border:0;border-radius:6px}
        @media print{.print{display:none}}
      </style></head><body>
        <h1>BẢNG KÊ TIẾP NHẬN CHI TIẾT</h1>
        <p class="sub">Kỳ ngày tiếp nhận: ${escape(dmY(data.from))} – ${escape(dmY(data.to))}</p>
        <div class="meta"><span>Số hồ sơ: <b>${data.summary.count}</b></span><span>Tổng phải thu (sau giảm): <b>${escape(money(data.summary.totalDue))}</b></span><span>Đã đóng: <b>${escape(money(data.summary.paidAmount))}</b></span><span>Còn lại: <b>${escape(money(data.summary.remainingAmount))}</b></span></div>
        <table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody>
        <tfoot><tr><td colspan="8">TỔNG CỘNG</td><td class="num">${escape(money(data.summary.totalDue))}</td><td class="num">${escape(money(data.summary.paidAmount))}</td><td class="num">${escape(money(data.summary.remainingAmount))}</td><td></td></tr></tfoot></table>
        <button class="print" onclick="window.print()">In bảng kê</button>
      </body></html>`);
      popup.document.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở được bảng kê để in.");
    } finally {
      setExportBusy(false);
    }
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
          onClick={() => void exportDetailLedgerCsv()}
          disabled={exportBusy}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#eadfe4] px-4 text-xs font-semibold text-[#6f5360] hover:bg-[#fbf7f9] disabled:opacity-40"
        >
          <FileSpreadsheet size={15} /> Xuất bảng kê chi tiết
        </button>
        <button
          type="button"
          onClick={() => void printDetailLedger()}
          disabled={exportBusy}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#eadfe4] px-4 text-xs font-semibold text-[#6f5360] hover:bg-[#fbf7f9] disabled:opacity-40"
        >
          <Printer size={15} /> In bảng kê
        </button>
      </div>
      {applied && (
        <>
          <p className="text-xs text-[#75646c]">
            Kỳ báo cáo (ngày tiếp nhận): <strong className="text-[#30232a]">{dmY(applied.from)} – {dmY(applied.to)}</strong>
          </p>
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
        </>
      )}
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white">
        <header className="border-b border-[#f0eaed] px-5 py-4">
          <h2 className="font-bold">Chi tiết theo hồ sơ tiếp nhận</h2>
          <p className="mt-1 text-xs text-[#96848d]">
            Lọc danh sách theo <strong>ngày tiếp nhận</strong> · <strong>Phải thu</strong> = doanh thu phải thu thực tế (đã trừ giảm giá trên phiếu đầu đợt đăng ký, hoặc số <em>phải thu</em> trên phiếu nếu không ghi giảm) · <strong>Đã đóng</strong> = tiền đã thu thực tế trên phiếu của đợt (cùng cách màn Học phí) · <strong>Còn lại</strong> = phải thu trừ đã đóng · Chưa có phiếu thì tạm dùng học phí niêm yết khóa
          </p>
        </header>
        {!applied ? (
          <p className="p-8 text-center text-sm text-[#887780]">Chọn khoảng ngày và bấm Xem báo cáo.</p>
        ) : rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-sm">
              <thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]">
                <tr>
                  <th className="px-5 py-3">NGÀY TIẾP NHẬN</th>
                  <th className="px-4 py-3">HỌC VIÊN</th>
                  <th className="px-4 py-3">KHÓA ĐĂNG KÝ</th>
                  <th className="px-4 py-3">NGƯỜI TIẾP NHẬN</th>
                  <th className="px-4 py-3 text-right">PHẢI THU (SAU GIẢM)</th>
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
                      <span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.studentCode}{row.studentPhone ? ` · ${row.studentPhone}` : ""}</span>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-[#5b4650]">{row.courseName}</td>
                    <td className="px-4 py-3.5 text-xs text-[#5b4650]">{row.referrerName}</td>
                    <td className="px-4 py-3.5 text-right font-semibold text-[#5b4650]">{money(row.totalDue)}</td>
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