"use client";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BookPlus, ChevronDown, PackagePlus, RefreshCw, Search, ShoppingCart, X } from "lucide-react";

type Book = { id: number; title: string; code: string; publisher: string; stock: number; costPrice: number; salePrice: number; status: string };
type Sale = { id: number; title: string; buyerName: string | null; quantity: number; unitPrice: number; soldAt: string };
type Receipt = { id: number; bookId: number; title: string; quantity: number; unitCost: number; receivedOn: string; receivedBy: string };
type MonthlyRow = { id: number; title: string; code: string; opening: number; inbound: number; outbound: number };
const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none focus:border-[#c77682]";
const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(Number(n) || 0)} ₫`;
const LOW = 5;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? `${config.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(config ? { "X-WP-Nonce": config.nonce } : {}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý yêu cầu.");
  return body as T;
}

async function saveBookRecord(book: Partial<Book> & { title: string; stock?: number; receivedOn?: string }) {
  await request("/api/books", { method: book.id ? "PATCH" : "POST", body: JSON.stringify(book) });
}

function MonthlyReport({ month, setMonth, rows }: { month: string; setMonth: (value: string) => void; rows: MonthlyRow[] }) {
  const withClosing = rows.map(row => ({ ...row, closing: Number(row.opening || 0) + Number(row.inbound || 0) - Number(row.outbound || 0) }));
  const total = withClosing.reduce((sum, row) => ({ opening: sum.opening + row.opening, inbound: sum.inbound + Number(row.inbound || 0), outbound: sum.outbound + Number(row.outbound || 0), closing: sum.closing + row.closing }), { opening: 0, inbound: 0, outbound: 0, closing: 0 });
  function exportCsv() {
    const lines = [["Mã", "Sách", "Tồn đầu kỳ", "Nhập trong kỳ", "Xuất trong kỳ", "Tồn cuối kỳ"], ...withClosing.map(row => [row.code, row.title, row.opening, row.inbound, row.outbound, row.closing])];
    const csv = "\uFEFF" + lines.map(line => line.map(cell => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `ton-kho-sach-${month}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white">
    <header className="flex flex-wrap items-end gap-3 border-b border-[#f0eaed] px-5 py-4"><div className="mr-auto"><h2 className="font-bold">Tồn kho theo tháng</h2><p className="mt-1 text-xs text-[#96848d]">Tồn đầu kỳ là số còn lại của các tháng trước. Nhập tính theo ngày phiếu nhập, xuất tính theo ngày bán.</p></div><label className="grid gap-1 text-[11px] font-semibold text-[#806d76]">Tháng<input type="month" value={month} onChange={event => setMonth(event.target.value)} className={input}/></label><button onClick={exportCsv} disabled={!rows.length} className="h-10 rounded-lg border border-[#eadfe4] px-3 text-xs font-semibold text-[#6f5360] disabled:opacity-40">Xuất CSV</button></header>
    <div className="grid gap-px bg-[#f0eaed] sm:grid-cols-4">{[["Tồn đầu kỳ", total.opening], ["Nhập trong kỳ", total.inbound], ["Xuất trong kỳ", total.outbound], ["Tồn cuối kỳ", total.closing]].map(([label, value]) => <div key={String(label)} className="bg-white px-5 py-4"><p className="text-[11px] text-[#8e7a83]">{label}</p><p className="mt-1 text-xl font-bold text-[#30232a]">{value}</p></div>)}</div>
    {withClosing.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">SÁCH</th><th className="px-3 py-3 text-right">TỒN ĐẦU KỲ</th><th className="px-3 py-3 text-right">NHẬP TRONG KỲ</th><th className="px-3 py-3 text-right">XUẤT TRONG KỲ</th><th className="px-5 py-3 text-right">TỒN CUỐI KỲ</th></tr></thead><tbody>{withClosing.map(row => <tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3"><span className="block font-semibold">{row.title}</span><span className="text-[11px] text-[#96848d]">{row.code || "Chưa có mã"}</span></td><td className="px-3 py-3 text-right">{row.opening}</td><td className="px-3 py-3 text-right">{row.inbound}</td><td className="px-3 py-3 text-right">{row.outbound}</td><td className="px-5 py-3 text-right font-semibold">{row.closing}</td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Tháng này chưa có phiếu nhập hoặc phiếu bán. Sách đã có số tồn trước khi ghi ngày nhập sẽ không vào báo cáo cho đến khi nhập bằng phiếu có ngày.</p>}
  </section>;
}

export default function BooksPanel({ mode, canManage, canSell, userName="" }: { mode: "catalog" | "receive" | "sell"; canManage: boolean; canSell: boolean; userName?:string }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [monthly, setMonthly] = useState<MonthlyRow[]>([]);
  const [tab, setTab] = useState<"stock" | "month">("stock");
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7));
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [saleBookSearch, setSaleBookSearch] = useState("");
  const [saleBookId, setSaleBookId] = useState("");
  const [saleBookDropdownOpen, setSaleBookDropdownOpen] = useState(false);
  const [receiveBookSearch, setReceiveBookSearch] = useState("");
  const [receiveBookId, setReceiveBookId] = useState("");
  const [receiveBookDropdownOpen, setReceiveBookDropdownOpen] = useState(false);
  const [receiveDate, setReceiveDate] = useState(() => new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date()));
  const [filter, setFilter] = useState<"all" | "low" | "out" | "inactive">("all");
  const [editor, setEditor] = useState<Book | "new" | null>(null);

  const reload = useCallback(async () => {
    try {
      const d = await request<{ books: Book[]; sales: Sale[]; receipts?: Receipt[]; monthly?: MonthlyRow[] }>(mode === "catalog" ? `/api/books?month=${encodeURIComponent(month)}` : "/api/books");
      setBooks(d.books);
      setSales(d.sales);
      setReceipts(d.receipts ?? []);
      setMonthly(d.monthly ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải kho sách.");
    }
  }, [mode, month]);
  useEffect(() => { void reload(); }, [reload]);

  const stats = useMemo(() => {
    const active = books.filter(book => book.status !== "inactive");
    return {
      sku: active.length,
      stock: active.reduce((sum, book) => sum + Number(book.stock || 0), 0),
      low: active.filter(book => book.stock > 0 && book.stock <= LOW).length,
      out: active.filter(book => book.stock <= 0).length,
      value: 0,
    };
  }, [books]);

  const visible = useMemo(() => books.filter(book => {
    const text = `${book.title} ${book.code} ${book.publisher ?? ""}`.toLowerCase();
    if (query && !text.includes(query.toLowerCase())) return false;
    if (filter === "inactive") return book.status === "inactive";
    if (book.status === "inactive") return false;
    if (filter === "low") return book.stock > 0 && book.stock <= LOW;
    if (filter === "out") return book.stock <= 0;
    return true;
  }), [books, query, filter]);

  async function saveBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    try {
      await saveBookRecord({
        id: editor && editor !== "new" ? editor.id : undefined,
        title: String(data.title),
        code: String(data.code ?? ""),
        publisher: String(data.publisher ?? ""),
        status: editor && editor !== "new" ? editor.status : "active",
      });
      setEditor(null);
      setMessage(editor === "new" ? "Đã nhập mặt hàng mới vào kho." : "Đã cập nhật mặt hàng.");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu sách.");
    } finally {
      setBusy(false);
    }
  }

  async function receiveStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!receiveBookId){setError("Vui lòng chọn sách cần nhập kho.");return;}
    const form = event.currentTarget;
    setError("");
    const data = Object.fromEntries(new FormData(form).entries());
    const dateMatch=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(data.receivedOn||""));
    if(!dateMatch){setError("Ngày nhập phải theo định dạng dd/mm/yyyy.");return;}
    const [,day,month,year]=dateMatch;
    const checkedDate=new Date(Number(year),Number(month)-1,Number(day));
    if(checkedDate.getFullYear()!==Number(year)||checkedDate.getMonth()!==Number(month)-1||checkedDate.getDate()!==Number(day)){setError("Ngày nhập không hợp lệ.");return;}
    const isoDate=`${year}-${month}-${day}`;
    setBusy(true);
    const quantity = Number(data.quantity);
    try {
      await request("/api/books", { method: "POST", body: JSON.stringify({ action: "receive", bookId: Number(data.bookId), quantity, unitCost: Number(data.unitCost), receivedOn: isoDate }) });
      form.reset();
      setReceiveDate(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date()));
      setReceiveBookId("");
      setReceiveBookSearch("");
      setMessage(`Đã nhập ${quantity} cuốn theo danh mục.`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể nhập kho.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(book: Book) {
    setError("");
    try {
      await saveBookRecord({ ...book, status: book.status === "inactive" ? "active" : "inactive" });
      setMessage(book.status === "inactive" ? "Đã mở bán lại." : "Đã ngưng mặt hàng.");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái.");
    }
  }

  async function sell(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!saleBookId){setError("Vui lòng chọn sách cần bán.");return;}
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    const printWindow=window.open("","_blank","width=820,height=900");
    setError("");
    try {
      const result=await request<{ok:boolean;id:number}>("/api/books", { method: "POST", body: JSON.stringify({ action: "sell", bookId: Number(data.bookId), quantity: Number(data.quantity), unitPrice: Number(data.unitPrice), buyerName: data.buyerName || "" }) });
      const book=books.find(item=>item.id===Number(data.bookId));
      if(printWindow&&book)printSale({id:result.id,title:book.title,buyerName:String(data.buyerName||""),quantity:Number(data.quantity),unitPrice:Number(data.unitPrice),soldAt:new Date().toISOString()},printWindow);
      else if(!printWindow)setError("Đã lưu phiếu, nhưng trình duyệt chặn cửa sổ in. Hãy cho phép pop-up để xem phiếu ngay sau khi lưu.");
      form.reset();
      setSaleBookId("");
      setSaleBookSearch("");
      setMessage("Đã ghi nhận bán sách và trừ tồn kho.");
      await reload();
    } catch (err) {
      printWindow?.close();
      setError(err instanceof Error ? err.message : "Không thể ghi nhận bán sách.");
    }
  }

  function printSale(sale: Sale, popup: Window | null = window.open("","_blank","width=820,height=900")) {
    if(!popup){setError("Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up rồi thử lại.");return;}
    const safe=(value:unknown)=>String(value??"").replace(/[&<>\"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[char]!);
    const total=Number(sale.quantity)*Number(sale.unitPrice);
    popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu bán sách BS-${String(sale.id).padStart(6,"0")}</title><style>*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#30232a;margin:32px auto;max-width:760px;line-height:1.45}header{position:relative;border-bottom:2px solid #871827;padding-bottom:14px;padding-right:130px}header h1{font-size:17px;letter-spacing:.4px;color:#871827;margin:0 0 4px}header p{margin:2px 0;font-size:12px}.receipt-no{position:absolute;right:0;top:0;text-align:right;font-size:11px}.receipt-no b{display:block;font-size:13px;margin-top:3px}h2{text-align:center;color:#871827;letter-spacing:1px;font-size:22px;margin:24px 0 2px}.date{text-align:center;color:#74666c;margin:0 0 20px}.meta{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;row-gap:0;margin-bottom:20px}.meta p{margin:0;padding:7px 0;border-bottom:1px dotted #c9bdc1}table{width:100%;border-collapse:collapse}th,td{padding:9px 10px;border:1px solid #d8cdd1;text-align:left}th{background:#f8f1f3;font-size:12px}td:last-child,th:last-child{text-align:right;white-space:nowrap}.total{text-align:right;margin-top:16px;font-size:18px;font-weight:bold;color:#871827}.sign{display:flex;justify-content:space-between;text-align:center;margin-top:40px;min-height:130px;break-inside:avoid;page-break-inside:avoid}.sign div{width:46%;font-weight:bold;min-height:125px}.sign small{display:block;font-weight:normal;font-style:italic;color:#74666c}.seller-name{display:block;margin-top:60px;color:#30232a;font-weight:normal;font-style:normal}.print{display:block;margin:24px auto;padding:10px 18px;border:0;border-radius:6px;background:#871827;color:white}@media print{body{margin:0 auto}.print{display:none}.sign{break-inside:avoid;page-break-inside:avoid}}</style></head><body><header><h1>CÔNG TY TNHH TIN HỌC NGOẠI NGỮ HẠNH PHÚC</h1><p>Trung tâm Ngoại ngữ Tin học Phúc An - Bliss Center</p><p>Đ/c: 231 ấp Thới Hòa, xã Hòa Bình, tỉnh Vĩnh Long</p><p>ĐT: 0779 447 816 &nbsp; | &nbsp; MST: 1501172530</p><div class="receipt-no">Mã phiếu<b>BS-${String(sale.id).padStart(6,"0")}</b></div></header><h2>PHIẾU BÁN SÁCH</h2><p class="date">Ngày lập: ${safe(new Date(sale.soldAt).toLocaleString("vi-VN"))}</p><div class="meta"><p>Người mua: <b>${safe(sale.buyerName||"")}</b></p><p>Nhân viên lập: <b>${safe(userName)}</b></p></div><table><thead><tr><th>Nội dung</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody><tr><td>${safe(sale.title)}</td><td>${sale.quantity}</td><td>${money(sale.unitPrice)}</td><td>${money(total)}</td></tr></tbody></table><p class="total">Tổng thanh toán: ${money(total)}</p><div class="sign"><div>Người mua<small>(Ký và ghi rõ họ tên)</small></div><div>Người bán<small>(Ký và ghi rõ họ tên)</small><strong class="seller-name">${safe(userName)}</strong></div></div><button class="print" onclick="window.print()">In phiếu</button></body></html>`);
    popup.document.write("<style>@page{size:A4;margin:15mm}@media print{body{max-width:none;width:auto;margin:0 auto}}</style>");
    popup.document.close();
  }

  const catalogBooks = books.filter(book => book.status !== "inactive");
  const saleBooks = catalogBooks.filter(book => {
    const term=saleBookSearch.trim().toLocaleLowerCase("vi-VN");
    return !term || book.title.toLocaleLowerCase("vi-VN").includes(term) || book.code.toLocaleLowerCase("vi-VN").includes(term) || book.publisher.toLocaleLowerCase("vi-VN").includes(term);
  });
  const receiveBooks = catalogBooks.filter(book=>{const term=receiveBookSearch.trim().toLocaleLowerCase("vi-VN");return !term||book.title.toLocaleLowerCase("vi-VN").includes(term)||book.code.toLocaleLowerCase("vi-VN").includes(term)||book.publisher.toLocaleLowerCase("vi-VN").includes(term);});
  if (mode === "receive") {
    return <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
      <form onSubmit={receiveStock} className="grid gap-3 rounded-2xl border border-[#eee7ea] bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative grid gap-1 text-xs font-semibold text-[#6c5962] sm:col-span-2"><span>Sách trong danh mục *</span><input type="hidden" name="bookId" value={receiveBookId}/><button type="button" aria-haspopup="listbox" aria-expanded={receiveBookDropdownOpen} onClick={()=>setReceiveBookDropdownOpen(open=>!open)} className={`${input} flex items-center justify-between gap-2 text-left font-normal`}><span className={receiveBookId?"text-[#30232a]":"text-[#96848d]"}>{(()=>{const selected=books.find(book=>String(book.id)===receiveBookId);return selected?`${selected.code?`${selected.code} · `:""}${selected.title} · tồn ${selected.stock}`:"Chọn sách"})()}</span><ChevronDown size={15} className="shrink-0 text-[#8f7c85]"/></button>{receiveBookDropdownOpen&&<div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-[#eadfe4] bg-white shadow-xl"><div className="relative border-b border-[#f0eaed] p-2"><Search size={14} className="absolute left-5 top-1/2 -translate-y-1/2 text-[#a68e98]"/><input autoFocus value={receiveBookSearch} onChange={event=>setReceiveBookSearch(event.target.value)} placeholder="Tìm theo tên, mã hoặc nhà xuất bản" aria-label="Tìm sách nhập kho" className="h-9 w-full rounded-lg border border-[#e8dfe3] pl-8 pr-3 text-xs font-normal outline-none focus:border-[#c77682]"/></div><div role="listbox" className="max-h-56 overflow-y-auto p-1">{receiveBooks.length?receiveBooks.map(book=><button key={book.id} type="button" role="option" aria-selected={String(book.id)===receiveBookId} onClick={()=>{setReceiveBookId(String(book.id));setReceiveBookSearch("");setReceiveBookDropdownOpen(false);}} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-normal hover:bg-[#fbf5f7]">{book.code?`${book.code} · `:""}{book.title}{book.publisher?` · ${book.publisher}`:""}<span className="ml-1 text-[#96848d]">· tồn {book.stock}</span></button>):<p className="px-3 py-4 text-center text-xs font-normal text-[#96848d]">Không tìm thấy sách phù hợp.</p>}</div></div>}</div>
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Giá nhập<input name="unitCost" type="number" min="0" required className={input}/></label>
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Ngày nhập<input name="receivedOn" type="text" inputMode="numeric" autoComplete="off" maxLength={10} required placeholder="dd/mm/yyyy" value={receiveDate} onChange={event=>{const digits=event.target.value.replace(/\D/g,"").slice(0,8);const formatted=digits.length<=2?digits:digits.length<=4?`${digits.slice(0,2)}/${digits.slice(2)}`:`${digits.slice(0,2)}/${digits.slice(2,4)}/${digits.slice(4)}`;setReceiveDate(formatted);}} className={input}/></label>
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Số lượng<input name="quantity" type="number" min="1" required defaultValue="1" className={input}/></label>
        <button disabled={!canManage || busy || !receiveBookId} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4"><PackagePlus size={15}/>Ghi phiếu nhập</button>
        {!catalogBooks.length && <p className="text-sm text-[#887780] sm:col-span-2 lg:col-span-4">Chưa có sách trong danh mục. Hãy thêm sách ở mục Danh mục sách trước.</p>}
      </form>
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Phiếu nhập gần đây</h2></header>{receipts.length ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY NHẬP</th><th className="px-3 py-3">SÁCH</th><th className="px-3 py-3 text-right">SỐ LƯỢNG</th><th className="px-3 py-3 text-right">GIÁ NHẬP</th><th className="px-5 py-3">NGƯỜI NHẬP</th></tr></thead><tbody>{receipts.map(row => <tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3">{new Date(`${row.receivedOn}T12:00:00`).toLocaleDateString("vi-VN")}</td><td className="px-3 py-3 font-semibold">{row.title}</td><td className="px-3 py-3 text-right font-semibold">{row.quantity}</td><td className="px-3 py-3 text-right">{money(row.unitCost)}</td><td className="px-5 py-3 text-[#96848d]">{row.receivedBy}</td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Chưa có phiếu nhập.</p>}</section>
    </div>;
  }

  if (mode === "catalog") {
    const editing = editor && editor !== "new" ? editor : null;
    return <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
      <div className="flex flex-wrap gap-2"><button onClick={() => setTab("stock")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === "stock" ? "bg-[#871827] text-white shadow" : "border border-[#eadfe4] bg-white text-[#705763]"}`}>Tồn kho</button><button onClick={() => setTab("month")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${tab === "month" ? "bg-[#871827] text-white shadow" : "border border-[#eadfe4] bg-white text-[#705763]"}`}>Báo cáo tháng</button></div>
      {tab === "month" ? <MonthlyReport month={month} setMonth={setMonth} rows={monthly} /> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[["Mặt hàng đang dùng", stats.sku], ["Tổng tồn", stats.stock], ["Sắp hết (≤5)", stats.low], ["Hết hàng", stats.out]].map(([label, value]) => <article key={String(label)} className="rounded-2xl border border-[#eee7ea] bg-white px-4 py-3.5"><p className="text-xs text-[#85727b]">{label}</p><p className="mt-1 text-2xl font-bold text-[#30232a]">{value}</p></article>)}
      </div>
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white">
        <header className="flex flex-wrap items-center gap-3 border-b border-[#f0eaed] px-5 py-4">
          <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a68e98]" size={15}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm tên hoặc mã sách" className="h-10 w-full rounded-lg border border-[#eadfe4] bg-[#fbf9fa] pl-9 pr-3 text-sm outline-none focus:border-[#c77682] focus:bg-white"/></div>
          <div className="flex flex-wrap gap-1.5">{([["all", "Tất cả"], ["low", "Sắp hết"], ["out", "Hết hàng"], ["inactive", "Ngưng"]] as const).map(([key, label]) => <button key={key} onClick={() => setFilter(key)} className={`h-10 rounded-lg px-3 text-xs font-semibold ${filter === key ? "bg-[#871827] text-white" : "border border-[#eadfe4] text-[#705763]"}`}>{label}</button>)}</div>
          <button onClick={() => void reload()} className="grid size-10 place-items-center rounded-lg border border-[#eadfe4]" aria-label="Tải lại"><RefreshCw size={14}/></button>
          {canManage && <button onClick={() => setEditor("new")} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white"><BookPlus size={15}/>Thêm mặt hàng</button>}
        </header>
        {visible.length ? <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.06em] text-[#9b8790]"><tr><th className="px-5 py-3">MÃ</th><th className="px-3 py-3">TÊN SÁCH</th><th className="px-3 py-3">NHÀ XUẤT BẢN</th><th className="px-3 py-3 text-right">TỒN</th><th className="px-3 py-3">TÌNH TRẠNG</th>{canManage && <th className="px-5 py-3 text-right">THAO TÁC</th>}</tr></thead><tbody>{visible.map(book => {
          const level = book.status === "inactive" ? "Ngưng" : book.stock <= 0 ? "Hết hàng" : book.stock <= LOW ? "Sắp hết" : "Đủ hàng";
          const tone = level === "Đủ hàng" ? "bg-[#e7f3ec] text-[#347958]" : level === "Sắp hết" ? "bg-[#fff5df] text-[#9a6a13]" : level === "Hết hàng" ? "bg-[#fff0eb] text-[#b65d48]" : "bg-[#f4f1f2] text-[#7b6971]";
          return <tr key={book.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3 font-semibold">{book.code || "—"}</td><td className="px-3 py-3 font-semibold">{book.title}</td><td className="px-3 py-3">{book.publisher || "—"}</td><td className="px-3 py-3 text-right text-base font-bold">{book.stock}</td><td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${tone}`}>{level}</span></td>{canManage && <td className="px-5 py-3 text-right"><button onClick={() => setEditor(book)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[#705763] hover:bg-[#f6f2f4]">Sửa</button><button onClick={() => void toggleStatus(book)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{book.status === "inactive" ? "Mở lại" : "Ngưng"}</button></td>}</tr>;
        })}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Không có mặt hàng phù hợp bộ lọc.</p>}
      </section>
      {editor && <div className="fixed inset-0 z-50 grid place-items-center bg-[#24151d]/45 p-4" onMouseDown={event => { if (event.target === event.currentTarget) setEditor(null); }}><form onSubmit={saveBook} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 className="font-bold">{editing ? "Sửa mặt hàng" : "Thêm mặt hàng"}</h2><button type="button" onClick={() => setEditor(null)} aria-label="Đóng"><X size={18}/></button></div><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-semibold">Mã sách<input name="code" required defaultValue={editing?.code} className={input}/></label><label className="grid gap-1 text-xs font-semibold">Tên sách<input name="title" required defaultValue={editing?.title} className={input}/></label><label className="grid gap-1 text-xs font-semibold sm:col-span-2">Nhà xuất bản<input name="publisher" required defaultValue={editing?.publisher} className={input}/></label></div><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setEditor(null)} className="h-10 rounded-lg border px-4 text-sm">Hủy</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-sm font-semibold text-white">{busy ? "Đang lưu…" : "Lưu kho"}</button></div></form></div>}
      </>}
    </div>;
  }

  return <div className="space-y-5">{error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}{message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
    <form onSubmit={sell} className="grid gap-3 rounded-2xl border border-[#eee7ea] bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
      <div className="relative grid gap-1 text-xs font-semibold text-[#6c5962] sm:col-span-2"><span>Sách trong danh mục *</span><input type="hidden" name="bookId" value={saleBookId}/><button type="button" aria-haspopup="listbox" aria-expanded={saleBookDropdownOpen} onClick={()=>setSaleBookDropdownOpen(open=>!open)} className={`${input} flex items-center justify-between gap-2 text-left font-normal`}><span className={saleBookId?"text-[#30232a]":"text-[#96848d]"}>{(()=>{const selected=books.find(book=>String(book.id)===saleBookId);return selected?`${selected.code?`${selected.code} · `:""}${selected.title} · còn ${selected.stock}`:"Chọn sách"})()}</span><ChevronDown size={15} className="shrink-0 text-[#8f7c85]"/></button>{saleBookDropdownOpen&&<div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-[#eadfe4] bg-white shadow-xl"><div className="relative border-b border-[#f0eaed] p-2"><Search size={14} className="absolute left-5 top-1/2 -translate-y-1/2 text-[#a68e98]"/><input autoFocus value={saleBookSearch} onChange={event=>setSaleBookSearch(event.target.value)} placeholder="Tìm theo tên, mã hoặc nhà xuất bản" aria-label="Tìm sách trong danh sách" className="h-9 w-full rounded-lg border border-[#e8dfe3] pl-8 pr-3 text-xs font-normal outline-none focus:border-[#c77682]"/></div><div role="listbox" className="max-h-56 overflow-y-auto p-1">{saleBooks.length?saleBooks.map(book=><button key={book.id} type="button" role="option" aria-selected={String(book.id)===saleBookId} disabled={book.stock<1} onClick={()=>{setSaleBookId(String(book.id));setSaleBookSearch("");setSaleBookDropdownOpen(false);}} className="block w-full rounded-lg px-3 py-2 text-left text-xs font-normal hover:bg-[#fbf5f7] disabled:cursor-not-allowed disabled:opacity-45">{book.code?`${book.code} · `:""}{book.title}{book.publisher?` · ${book.publisher}`:""}<span className="ml-1 text-[#96848d]">· còn {book.stock}</span></button>):<p className="px-3 py-4 text-center text-xs font-normal text-[#96848d]">Không tìm thấy sách phù hợp.</p>}</div></div>}</div>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Số lượng<input name="quantity" type="number" min="1" required defaultValue="1" className={input}/></label>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Giá bán<input name="unitPrice" type="number" min="0" required className={input}/></label>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Người mua<input name="buyerName" type="text" maxLength={255} className={input} placeholder="Nhập tên người mua (không bắt buộc)"/></label>
      <button disabled={!canSell || !saleBookId || !catalogBooks.some(book => book.stock > 0)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4"><ShoppingCart size={15}/>Ghi phiếu bán</button>
      {!catalogBooks.length && <p className="text-sm text-[#887780] sm:col-span-2 lg:col-span-4">Chưa có sách trong danh mục.</p>}
    </form>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Giao dịch sách gần đây</h2></header>{sales.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">SÁCH</th><th className="px-4 py-3">NGƯỜI MUA</th><th className="px-4 py-3">SỐ LƯỢNG</th><th className="px-4 py-3 text-right">THÀNH TIỀN</th><th className="px-4 py-3 text-right">PHIẾU</th></tr></thead><tbody>{sales.map(sale => <tr key={sale.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3">{sale.title}<span className="mt-1 block text-[11px] text-[#96848d]">{new Date(sale.soldAt).toLocaleDateString("vi-VN")}</span></td><td className="px-4 py-3">{sale.buyerName||"Khách mua"}</td><td className="px-4 py-3">{sale.quantity}</td><td className="px-4 py-3 text-right font-semibold">{money(sale.quantity * sale.unitPrice)}</td><td className="px-4 py-3 text-right"><button onClick={()=>printSale(sale)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">In phiếu</button></td></tr>)}</tbody></table></div> : <p className="p-6 text-sm text-[#887780]">Chưa ghi nhận giao dịch.</p>}</section>
  </div>;
}
