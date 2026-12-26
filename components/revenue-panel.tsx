"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowDownToLine } from "lucide-react";

type Row = { classId: number | null; className: string | null; employeeName: string | null; paymentMethod: string; paidDate: string; receipts: number; revenue: number };
type ReferrerRow = { referrerEmployeeId: number; referrerName: string; receipts: number; students: number; revenue: number };
const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(Number(n) || 0)} ₫`;
const dmY = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "—");
const methodName = (v: string) => ({ cash: "Tiền mặt", bank_transfer: "Chuyển khoản", card: "Thẻ", other: "Khác" } as Record<string, string>)[v] || (v ? v : "Tiền mặt");
const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;

async function request<T>(url: string): Promise<T> {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? `${config.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const r = await fetch(endpoint, { headers: config ? { "X-WP-Nonce": config.nonce } : {}, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || d.message || "Không thể tải báo cáo doanh thu.");
  return d as T;
}

export default function RevenuePanel() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [rows, setRows] = useState<Row[]>([]);
  const [referrers, setReferrers] = useState<ReferrerRow[]>([]);
  const [bookRevenue, setBookRevenue] = useState(0);
  const [bookGrossProfit, setBookGrossProfit] = useState(0);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const d = await request<{ tuition: Row[]; byReferrer?: ReferrerRow[]; bookRevenue: number; bookGrossProfit: number }>(`/api/reports/revenue?month=${encodeURIComponent(month)}`);
      setRows(d.tuition);
      setReferrers(d.byReferrer ?? []);
      setBookRevenue(Number(d.bookRevenue) || 0);
      setBookGrossProfit(Number(d.bookGrossProfit) || 0);
      setError("");
    } catch (e) {
      setRows([]);
      setReferrers([]);
      setBookRevenue(0);
      setBookGrossProfit(0);
      setError(e instanceof Error ? e.message : "Không thể tải báo cáo.");
    }
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const total = rows.reduce((s, r) => s + Number(r.revenue || 0), 0);
  const days = Array.from(rows.reduce((map, row) => {
    const item = map.get(row.paidDate) || { paidDate: row.paidDate, receipts: 0, revenue: 0 };
    item.receipts += Number(row.receipts) || 0;
    item.revenue += Number(row.revenue) || 0;
    map.set(row.paidDate, item);
    return map;
  }, new Map<string, { paidDate: string; receipts: number; revenue: number }>()).values()).sort((a, b) => b.paidDate.localeCompare(a.paidDate));
  const methods = Array.from(rows.reduce((map, row) => {
    const key = `${row.paidDate}|${row.paymentMethod}`;
    const item = map.get(key) || { paidDate: row.paidDate, paymentMethod: row.paymentMethod, receipts: 0, revenue: 0 };
    item.receipts += Number(row.receipts) || 0;
    item.revenue += Number(row.revenue) || 0;
    map.set(key, item);
    return map;
  }, new Map<string, { paidDate: string; paymentMethod: string; receipts: number; revenue: number }>()).values()).sort((a, b) => b.paidDate.localeCompare(a.paidDate) || a.paymentMethod.localeCompare(b.paymentMethod));

  const hasExportData = Boolean(total || bookRevenue || referrers.length || days.length || methods.length);
  function exportCsv() {
    const monthLabel = `${month.slice(5)}/${month.slice(0, 4)}`;
    const lines: string[][] = [
      ["Báo cáo doanh thu", monthLabel],
      ["Học phí đã thu", String(total)],
      ["Doanh thu bán sách", String(bookRevenue)],
      ["Lãi gộp sách", String(bookGrossProfit)],
      [],
      ["Tổng hợp thu học phí theo ngày"],
      ["Ngày thu", "Số phiếu", "Tổng tiền"],
      ...days.map(day => [dmY(day.paidDate), String(day.receipts), String(day.revenue)]),
      [],
      ["Doanh thu học phí theo người tiếp nhận"],
      ["Người tiếp nhận", "Số lần thu", "Học viên", "Doanh thu"],
      ...referrers.map(row => [row.referrerName, String(row.receipts), String(row.students), String(row.revenue)]),
      [],
      ["Chi tiết theo ngày và hình thức thanh toán"],
      ["Ngày", "Hình thức", "Phiếu thu", "Doanh thu"],
      ...methods.map(row => [dmY(row.paidDate), methodName(row.paymentMethod), String(row.receipts), String(row.revenue)]),
    ];
    const csv = "\uFEFF" + lines.map(line => line.map(csvCell).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `bao-cao-doanh-thu-${month}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return <div className="space-y-5">
    {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Tháng báo cáo<input type="month" value={month} onChange={e => setMonth(e.target.value)} className="h-10 rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm"/></label>
      <button type="button" onClick={exportCsv} disabled={!hasExportData || Boolean(error)} className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#eadfe4] px-4 text-xs font-semibold text-[#6f5360] hover:bg-[#fbf7f9] disabled:opacity-40"><ArrowDownToLine size={15}/> Xuất báo cáo CSV</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3"><Card title="Học phí đã thu" value={money(total)}/><Card title="Doanh thu bán sách" value={money(bookRevenue)}/><Card title="Lãi gộp sách" value={money(bookGrossProfit)}/></div>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Tổng hợp thu học phí theo ngày</h2><p className="mt-1 text-xs text-[#96848d]">Số phiếu và tổng tiền theo ngày xác nhận thu</p></header>{days.length ? <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY THU</th><th className="px-4 py-3 text-center">SỐ PHIẾU</th><th className="px-4 py-3 text-right">TỔNG TIỀN</th></tr></thead><tbody>{days.map(day => <tr key={day.paidDate} className="border-t border-[#f3edf0]"><td className="px-5 py-3">{dmY(day.paidDate)}</td><td className="px-4 py-3 text-center">{day.receipts}</td><td className="px-4 py-3 text-right font-semibold text-[#871827]">{money(day.revenue)}</td></tr>)}</tbody></table></div> : <p className="p-7 text-center text-sm text-[#887780]">Chưa có học phí được xác nhận trong tháng.</p>}</section>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Doanh thu học phí theo người tiếp nhận</h2><p className="mt-1 text-xs text-[#96848d]">Tổng tiền đã thu trong tháng, gắn với người tiếp nhận trên hồ sơ tiếp nhận của học viên</p></header>{referrers.length ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">NGƯỜI TIẾP NHẬN</th><th className="px-4 py-3 text-center">SỐ LẦN THU</th><th className="px-4 py-3 text-center">HỌC VIÊN</th><th className="px-4 py-3 text-right">DOANH THU</th></tr></thead><tbody>{referrers.map(row => <tr key={`${row.referrerEmployeeId}-${row.referrerName}`} className="border-t border-[#f3edf0]"><td className="px-5 py-3 font-semibold text-[#3d3036]">{row.referrerName}</td><td className="px-4 py-3 text-center">{row.receipts}</td><td className="px-4 py-3 text-center">{row.students}</td><td className="px-4 py-3 text-right font-semibold text-[#871827]">{money(row.revenue)}</td></tr>)}</tbody></table></div> : <p className="p-7 text-center text-sm text-[#887780]">Chưa có học phí được xác nhận trong tháng.</p>}</section>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Chi tiết thu theo ngày và hình thức thanh toán</h2><p className="mt-1 text-xs text-[#96848d]">Phân loại các phiếu thu đã xác nhận theo phương thức thanh toán</p></header>{methods.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY</th><th className="px-4 py-3">HÌNH THỨC</th><th className="px-4 py-3 text-center">PHIẾU THU</th><th className="px-4 py-3 text-right">DOANH THU</th></tr></thead><tbody>{methods.map((r, i) => <tr key={`${r.paidDate}-${r.paymentMethod}-${i}`} className="border-t border-[#f3edf0]"><td className="px-5 py-3">{dmY(r.paidDate)}</td><td className="px-4 py-3">{methodName(r.paymentMethod)}</td><td className="px-4 py-3 text-center">{r.receipts}</td><td className="px-4 py-3 text-right font-semibold text-[#871827]">{money(r.revenue)}</td></tr>)}</tbody></table></div> : <p className="p-7 text-center text-sm text-[#887780]">Chưa có học phí được xác nhận trong tháng.</p>}</section>
  </div>;
}

function Card({ title, value }: { title: string; value: string }) {
  return <article className="rounded-2xl border border-[#eee7ea] bg-white p-5"><p className="text-xs text-[#887780]">{title}</p><strong className="mt-2 block text-xl text-[#871827]">{value}</strong></article>;
}