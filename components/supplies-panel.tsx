"use client";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { ChevronDown, PackagePlus, RefreshCw, Search, X } from "lucide-react";
import { usePagedList } from "@/components/list-pager";

type Item = { id: number; code: string; name: string; unit: string; stock: number; status: string };
type Receipt = { id: number; receiptCode?: string; name: string; quantity: number; unitCost: number; receivedOn: string; supplier: string; receivedBy: string };
type Issue = { id: number; name: string; quantity: number; issuedOn: string; recipient: string; issuedBy: string };
type MonthlyRow = { id: number; code: string; name: string; unit: string; opening: number; inbound: number; outbound: number };
const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none focus:border-[#c77682]";
const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(Number(n) || 0)} ₫`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? `${config.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(config ? { "X-WP-Nonce": config.nonce } : {}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý yêu cầu.");
  return body as T;
}

export default function SuppliesPanel({ mode, canManage }: { mode: "catalog" | "receive" | "issue"; canManage: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [monthly, setMonthly] = useState<MonthlyRow[]>([]);
  const [tab, setTab] = useState<"stock" | "month">("stock");
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7));
  const [editor, setEditor] = useState<Item | "new" | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [receiveLines, setReceiveLines] = useState<Array<{itemId:string;quantity:string;unitCost:string}>>([{itemId:"",quantity:"1",unitCost:""}]);
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [receiveSupplier, setReceiveSupplier] = useState("");
  const [issueItemId, setIssueItemId] = useState("");
  const active = useMemo(() => items.filter(item => item.status !== "inactive"), [items]);
  const catalogPage = usePagedList(items, items.map(item => item.id).join(","));

  const reload = useCallback(async () => {
    try {
      const data = await request<{ items: Item[]; receipts: Receipt[]; issues: Issue[]; monthly?: MonthlyRow[] }>(mode === "catalog" ? `/api/supplies?month=${encodeURIComponent(month)}` : "/api/supplies");
      setItems(data.items); setReceipts(data.receipts); setIssues(data.issues); setMonthly(data.monthly ?? []);
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể tải văn phòng phẩm."); }
  }, [mode, month]);
  useEffect(() => { void reload(); }, [reload]);

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const editing = editor && editor !== "new" ? editor : null;
    try {
      await request("/api/supplies", { method: editing ? "PATCH" : "POST", body: JSON.stringify({ id: editing?.id, name: data.name, code: data.code, unit: data.unit, status: editing?.status ?? "active" }) });
      setEditor(null); setMessage(editing ? "Đã cập nhật mặt hàng." : "Đã thêm vào danh mục."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể lưu."); }
    finally { setBusy(false); }
  }
  async function post(event: FormEvent<HTMLFormElement>, action: "receive" | "issue") {
    event.preventDefault();
    const selectedItemId=issueItemId;
    if(action==="issue"&&!selectedItemId){setError("Vui lòng chọn mặt hàng.");return;}
    const form = event.currentTarget;
    setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      if(action==="receive"){
        const lines=receiveLines.map(line=>({itemId:Number(line.itemId),quantity:Number(line.quantity),unitCost:Number(line.unitCost)}));
        if(lines.some(line=>!line.itemId||!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unitCost)||line.unitCost<0)){setError("Vui lòng chọn mặt hàng và nhập số lượng, giá hợp lệ cho từng dòng.");return;}
        await request("/api/supplies", { method: "POST", body: JSON.stringify({ action, lines, receivedOn: data.receivedOn, supplier: data.supplier }) });
        setReceiveLines([{itemId:"",quantity:"1",unitCost:""}]);setReceiveSupplier("");setReceiveModalOpen(false);
      } else {
        await request("/api/supplies", { method: "POST", body: JSON.stringify({ action, ...data, itemId: Number(data.itemId), quantity: Number(data.quantity), unitCost: Number(data.unitCost || 0) }) });
        setIssueItemId("");
      }
      form.reset(); setMessage(action === "receive" ? "Đã ghi phiếu nhập." : "Đã ghi phiếu xuất."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể ghi phiếu."); }
    finally { setBusy(false); }
  }
  async function toggle(item: Item) {
    try { await request("/api/supplies", { method: "PATCH", body: JSON.stringify({ ...item, status: item.status === "inactive" ? "active" : "inactive" }) }); await reload(); }
    catch (err) { setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái."); }
  }

  const alerts = <>{mode==="receive"&&<header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eee7ea] bg-white p-5"><div><h2 className="text-lg font-bold text-[#30232a]">Phiếu nhập văn phòng phẩm</h2><p className="mt-1 text-sm text-[#887780]">Tạo và theo dõi các phiếu nhập gồm nhiều mặt hàng.</p></div><button type="button" onClick={()=>{setError("");setReceiveModalOpen(true);}} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-4 text-sm font-semibold text-white"><PackagePlus size={16}/>Tạo phiếu nhập</button></header>}{error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}{message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}</>;
  if (mode === "receive") return <div className="space-y-5">{alerts}<form role="dialog" aria-modal="true" aria-labelledby="supply-receive-title" onSubmit={event => void post(event, "receive")} className={`${receiveModalOpen?"fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(94vw,900px)] -translate-x-1/2 -translate-y-1/2 content-start overflow-y-auto rounded-2xl border border-[#eee7ea] bg-white p-5 shadow-[0_0_0_9999px_rgba(36,23,29,0.55),0_20px_60px_rgba(0,0,0,0.25)]":"hidden"} grid gap-3 sm:grid-cols-2 lg:grid-cols-4`}><div id="supply-receive-title" className="-mx-5 -mt-5 mb-1 flex items-center justify-between rounded-t-2xl bg-[#871827] px-5 py-4 text-white sm:col-span-2 lg:col-span-4"><div><h3 className="text-lg font-bold">Tạo phiếu nhập văn phòng phẩm</h3><p className="mt-1 text-xs text-white/75">{receiveLines.length} dòng hàng · Thông tin áp dụng chung cho phiếu</p></div><button type="button" aria-label="Dong" onClick={()=>setReceiveModalOpen(false)} className="grid size-9 place-items-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20">&times;</button></div><label className="grid gap-1 text-xs font-semibold">Ngày nhập<input name="receivedOn" type="date" required className={input}/></label><label className="grid gap-1 text-xs font-semibold sm:col-span-2">Nhà cung cấp<input name="supplier" type="text" maxLength={255} value={receiveSupplier} onChange={event=>setReceiveSupplier(event.target.value)} className={input} placeholder="Tên nhà cung cấp chung cho phiếu"/></label><div className="space-y-3 sm:col-span-2 lg:col-span-4"><div className="flex items-center justify-between"><h3 className="text-sm font-bold">Các mặt hàng trong phiếu</h3><button type="button" onClick={()=>setReceiveLines(lines=>[...lines,{itemId:"",quantity:"1",unitCost:""}])} className="rounded-lg border border-[#eadfe4] px-3 py-2 text-xs font-semibold text-[#871827]">+ Thêm mặt hàng</button></div>{receiveLines.map((line,index)=><div key={index} className="grid gap-3 rounded-xl border border-[#f0e9ed] p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]"><label className="grid gap-1 text-xs font-semibold">Mặt hàng *<SearchableItemDropdown items={active} value={line.itemId} onChange={itemId=>setReceiveLines(lines=>lines.map((item,i)=>i===index?{...item,itemId}:item))}/></label><label className="grid gap-1 text-xs font-semibold">Số lượng<input type="number" min="1" required value={line.quantity} onChange={event=>setReceiveLines(lines=>lines.map((item,i)=>i===index?{...item,quantity:event.target.value}:item))} className={input}/></label><label className="grid gap-1 text-xs font-semibold">Giá nhập<input type="number" min="0" required value={line.unitCost} onChange={event=>setReceiveLines(lines=>lines.map((item,i)=>i===index?{...item,unitCost:event.target.value}:item))} className={input}/></label><button type="button" disabled={receiveLines.length===1} onClick={()=>setReceiveLines(lines=>lines.filter((_,i)=>i!==index))} className="self-end rounded-lg px-3 py-2 text-xs font-semibold text-[#a23848] disabled:opacity-30">Xóa</button></div>)}</div><button disabled={!canManage || busy || !receiveLines.every(line=>line.itemId)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#871827] text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4"><PackagePlus size={15}/>Ghi phiếu nhập · {receiveLines.length} dòng</button></form><Moves title="Phiếu nhập gần đây" rows={receipts.map(row => ({ id: row.id, receiptCode: row.receiptCode, date: row.receivedOn, name: row.name, quantity: row.quantity, extra: `${money(row.unitCost)} · ${row.supplier||"Chưa có nhà cung cấp"}`, who: row.receivedBy }))} extraLabel="GIÁ NHẬP · NHÀ CUNG CẤP"/></div>;
  if (mode === "issue") return <div className="space-y-5">{alerts}<form onSubmit={event => void post(event, "issue")} className="grid gap-3 rounded-2xl border border-[#eee7ea] bg-white p-5 sm:grid-cols-2 lg:grid-cols-4"><div className="relative grid gap-1 text-xs font-semibold sm:col-span-2"><span>Mặt hàng *</span><input name="itemId" type="hidden" value={issueItemId}/><SearchableItemDropdown items={active} value={issueItemId} onChange={setIssueItemId} disableOutOfStock/></div><label className="grid gap-1 text-xs font-semibold">Số lượng<input name="quantity" type="number" min="1" required defaultValue="1" className={input}/></label><label className="grid gap-1 text-xs font-semibold">Ngày xuất<input name="issuedOn" type="date" required className={input}/></label><label className="grid gap-1 text-xs font-semibold sm:col-span-2">Người nhận<input name="recipient" className={input} placeholder="Bộ phận hoặc người nhận"/></label><button disabled={!canManage || busy || !issueItemId || !active.some(item => item.stock > 0)} className="h-10 rounded-lg bg-[#871827] text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4">Ghi phiếu xuất</button></form><Moves title="Phiếu xuất gần đây" rows={issues.map(row => ({ id: row.id, date: row.issuedOn, name: row.name, quantity: row.quantity, extra: row.recipient || "—", who: row.issuedBy }))} extraLabel="NGƯỜI NHẬN"/></div>;

  const editing = editor && editor !== "new" ? editor : null;
  const rows = tab === "month" ? monthly.map(row => ({ ...row, closing: Number(row.opening) + Number(row.inbound) - Number(row.outbound) })) : [];
  function exportStockReport() {
    const content = [["Mã", "Tên mặt hàng", "Đơn vị", "Tồn đầu kỳ", "Nhập trong kỳ", "Xuất trong kỳ", "Tồn cuối kỳ"], ...rows.map(row => [row.code, row.name, row.unit, row.opening, row.inbound, row.outbound, row.closing])];
    const csv = "\uFEFF" + content.map(row => row.map(value => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `ton-kho-van-phong-pham-${month}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  return <div className="space-y-5">{alerts}
    <div className="flex gap-2"><button onClick={() => setTab("stock")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === "stock" ? "bg-[#871827] text-white" : "border bg-white"}`}>Danh mục</button><button onClick={() => setTab("month")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === "month" ? "bg-[#871827] text-white" : "border bg-white"}`}>Báo cáo tồn</button>{canManage && tab === "stock" && <button onClick={() => setEditor("new")} className="ml-auto h-10 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white">Thêm mặt hàng</button>}</div>
    {tab === "month" ? <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4"><div className="min-w-0"><h2 className="font-bold">Tồn văn phòng phẩm theo tháng</h2><p className="mt-1 text-xs text-[#96848d]">Báo cáo tháng {month}</p></div><div className="flex shrink-0 flex-wrap items-center gap-2"><input aria-label="Tháng báo cáo" type="month" value={month} onChange={event => setMonth(event.target.value)} className={input + " w-40 max-w-full"}/><button onClick={exportStockReport} disabled={!rows.length} className="h-10 min-w-[104px] shrink-0 whitespace-nowrap rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-40">Xuất CSV</button></div></header>{rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">MẶT HÀNG</th><th className="px-3 py-3 text-right">TỒN ĐẦU</th><th className="px-3 py-3 text-right">NHẬP</th><th className="px-3 py-3 text-right">XUẤT</th><th className="px-5 py-3 text-right">TỒN CUỐI</th></tr></thead><tbody>{rows.map(row => <tr key={row.id} className="border-t"><td className="px-5 py-3"><span className="font-semibold">{row.name}</span><span className="mt-1 block text-[11px] text-[#96848d]">{row.code || "Chưa có mã"} · {row.unit}</span></td><td className="px-3 py-3 text-right">{row.opening}</td><td className="px-3 py-3 text-right">{row.inbound}</td><td className="px-3 py-3 text-right">{row.outbound}</td><td className="px-5 py-3 text-right font-semibold">{row.closing}</td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Tháng này chưa có phiếu nhập hoặc phiếu xuất.</p>}</section>
    : <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="flex justify-end border-b px-5 py-3"><button onClick={() => void reload()} aria-label="Tải lại" className="grid size-9 place-items-center rounded-lg border"><RefreshCw size={14}/></button></header>{items.length ? <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">MÃ</th><th className="px-3 py-3">TÊN</th><th className="px-3 py-3">ĐƠN VỊ</th><th className="px-3 py-3 text-right">TỒN</th><th className="px-3 py-3">TRẠNG THÁI</th>{canManage && <th className="px-5 py-3 text-right">THAO TÁC</th>}</tr></thead><tbody>{catalogPage.rows.map(item => <tr key={item.id} className="border-t"><td className="px-5 py-3 font-semibold">{item.code || "—"}</td><td className="px-3 py-3">{item.name}</td><td className="px-3 py-3">{item.unit}</td><td className="px-3 py-3 text-right font-bold">{item.stock}</td><td className="px-3 py-3">{item.status === "inactive" ? "Ngưng" : item.stock <= 0 ? "Hết" : "Đang dùng"}</td>{canManage && <td className="px-5 py-3 text-right"><button onClick={() => setEditor(item)} className="px-2 py-1 text-xs font-semibold">Sửa</button><button onClick={() => void toggle(item)} className="px-2 py-1 text-xs font-semibold text-[#84737b]">{item.status === "inactive" ? "Mở lại" : "Ngưng"}</button></td>}</tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Chưa có văn phòng phẩm.</p>}{catalogPage.pager}</section>}
    {editor && <div className="fixed inset-0 z-50 grid place-items-center bg-[#24151d]/45 p-4" onMouseDown={event => { if (event.target === event.currentTarget) setEditor(null); }}><form onSubmit={saveItem} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5"><div className="flex justify-between"><h2 className="font-bold">{editing ? "Sửa mặt hàng" : "Thêm mặt hàng"}</h2><button type="button" onClick={() => setEditor(null)} aria-label="Đóng"><X size={18}/></button></div><label className="grid gap-1 text-xs font-semibold">Mã<input name="code" defaultValue={editing?.code} className={input}/></label><label className="grid gap-1 text-xs font-semibold">Tên<input name="name" required defaultValue={editing?.name} className={input}/></label><label className="grid gap-1 text-xs font-semibold">Đơn vị<input name="unit" required defaultValue={editing?.unit ?? "cái"} className={input}/></label><button disabled={busy} className="h-10 w-full rounded-lg bg-[#871827] text-sm font-semibold text-white">Lưu danh mục</button></form></div>}
  </div>;
}

function SearchableItemDropdown({ items, value, onChange, disableOutOfStock = false }: { items: Item[]; value: string; onChange: (value: string) => void; disableOutOfStock?: boolean }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = items.find(item => String(item.id) === value);
  const filtered = items.filter(item => `${item.code} ${item.name} ${item.unit}`.toLocaleLowerCase("vi-VN").includes(search.trim().toLocaleLowerCase("vi-VN")));

  return <div className="relative">
    <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)} className={`${input} flex items-center justify-between gap-2 text-left font-normal`}>
      <span className={selected ? "truncate text-[#30232a]" : "text-[#96848d]"}>{selected ? `${selected.code} · ${selected.name} · tồn ${selected.stock} ${selected.unit}` : "Chọn trong danh mục"}</span>
      <ChevronDown size={15} className="shrink-0 text-[#74616a]"/>
    </button>
    {open && <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-[#eee1e6] bg-white shadow-xl">
      <div className="relative border-b border-[#f1e9ed] p-2"><Search size={14} className="absolute left-5 top-1/2 -translate-y-1/2 text-[#a18c95]"/><input autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Tìm theo tên, mã hoặc đơn vị" className="h-9 w-full rounded-lg border border-[#eadde2] pl-8 pr-3 text-xs font-normal outline-none focus:border-[#a75361]"/></div>
      <div role="listbox" className="max-h-56 overflow-y-auto p-1">
        {filtered.length ? filtered.map(item => <button key={item.id} type="button" role="option" aria-selected={String(item.id) === value} disabled={disableOutOfStock && item.stock < 1} onClick={() => { onChange(String(item.id)); setSearch(""); setOpen(false); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs font-normal text-[#493840] hover:bg-[#faf5f7] disabled:cursor-not-allowed disabled:opacity-40"><span>{item.code} · {item.name}</span><span className="shrink-0 text-[#8b747e]">tồn {item.stock} {item.unit}</span></button>) : <p className="px-3 py-3 text-xs font-normal text-[#96848d]">Không tìm thấy mặt hàng.</p>}
      </div>
    </div>}
  </div>;
}

function Moves({ title, rows, extraLabel }: { title: string; extraLabel: string; rows: Array<{ id: number; receiptCode?: string; date: string; name: string; quantity: number; extra: string; who: string }> }) {
  const page = usePagedList(rows, rows.map(row => row.id).join(","));
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b px-5 py-4"><h2 className="font-bold">{title}</h2></header>{rows.length ? <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY</th><th className="px-3 py-3">MẶT HÀNG</th><th className="px-3 py-3 text-right">SỐ LƯỢNG</th><th className="px-3 py-3">{extraLabel}</th><th className="px-5 py-3">NGƯỜI GHI</th></tr></thead><tbody>{page.rows.map(row => <tr key={row.id} className="border-t"><td className="px-5 py-3">{new Date(`${String(row.date).slice(0, 10)}T12:00:00`).toLocaleDateString("vi-VN")}</td><td className="px-3 py-3 font-semibold">{row.name}</td><td className="px-3 py-3 text-right">{row.quantity}</td><td className="px-3 py-3">{row.extra}</td><td className="px-5 py-3 text-[#96848d]">{row.who}</td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Chưa có phiếu.</p>}{page.pager}</section>;
}
