"use client";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BookPlus, Calendar, ChevronDown, PackagePlus, RefreshCw, Search, ShoppingCart, X } from "lucide-react";
import { usePagedList } from "@/components/list-pager";

type Book = { id: number; title: string; code: string; publisher: string; stock: number; costPrice: number; salePrice: number; status: string };
type Sale = { id: number; title: string; buyerName: string | null; quantity: number; unitPrice: number; paymentMethod?: string; saleCode?: string; soldAt: string };
const paymentLabels: Record<string, string> = { cash: "Tiền mặt", bank_transfer: "Chuyển khoản", card: "Thẻ", other: "Khác" };
type Receipt = { id: number; receiptCode?: string; bookId: number; title: string; quantity: number; unitCost: number; receivedOn: string; supplier: string; receivedBy: string };
type MonthlyRow = { id: number; title: string; code: string; opening: number; inbound: number; outbound: number };
const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none focus:border-[#c77682]";
const money = (n: number) => `${new Intl.NumberFormat("vi-VN").format(Number(n) || 0)} ₫`;
const todayDmY = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
const maskDate = (value: string) => { const digits = value.replace(/\D/g, "").slice(0, 8); return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join("/"); };
const toIsoDate = (value: string) => { const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value); if (!match) return ""; const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]); const date = new Date(year, month - 1, day); return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? `${match[3]}-${match[2]}-${match[1]}` : ""; };
function ReportDateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="grid gap-1 text-[11px] font-semibold text-[#806d76]">{label}<span className="relative block"><input inputMode="numeric" placeholder="dd/mm/yyyy" maxLength={10} value={value} onChange={event => onChange(maskDate(event.target.value))} className="h-9 w-full rounded-lg border border-[#eadfe4] bg-white px-3 pr-9 text-xs font-normal text-[#30232a] outline-none focus:border-[#c77682]"/><input type="date" tabIndex={-1} value={toIsoDate(value)} onChange={event => { const [year, month, day] = event.target.value.split("-"); if (year && month && day) onChange(`${day}/${month}/${year}`); }} className="absolute right-0 top-0 h-9 w-9 opacity-0" aria-label={`Chọn ${label.toLowerCase()}`} /><Calendar size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#806d76]"/></span></label>;
}
const LOW = 5;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? `${config.restUrl.replace(/\/$/u, "")}${url.replace(/^\/api(?=\/|$)/u, "")}` : url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(config ? { "X-WP-Nonce": config.nonce } : {}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý yêu cầu.");
  return body as T;
}

function SearchableBookDropdown({ books, value, onChange }: { books: Book[]; value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selected = books.find(book => String(book.id) === value);
  const filtered = books.filter(book => `${book.code} ${book.title} ${book.publisher}`.toLocaleLowerCase("vi-VN").includes(search.trim().toLocaleLowerCase("vi-VN")));
  return <div className="relative">
    <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)} className={`${input} flex items-center justify-between gap-2 text-left font-normal`}><span className={selected ? "truncate text-[#30232a]" : "text-[#96848d]"}>{selected ? `${selected.code ? `${selected.code} · ` : ""}${selected.title} · tồn ${selected.stock}` : "Chọn sách"}</span><ChevronDown size={15} className="shrink-0 text-[#74616a]"/></button>
    {open && <div className="absolute left-0 right-0 top-full z-40 mt-1 overflow-hidden rounded-xl border border-[#eee1e6] bg-white shadow-xl"><div className="relative border-b border-[#f1e9ed] p-2"><Search size={14} className="absolute left-5 top-1/2 -translate-y-1/2 text-[#a18c95]"/><input autoFocus value={search} onChange={event => setSearch(event.target.value)} placeholder="Tìm theo tên, mã hoặc nhà xuất bản" aria-label="Tìm sách trong danh sách" className="h-9 w-full rounded-lg border border-[#eadde2] pl-8 pr-3 text-xs font-normal outline-none focus:border-[#a75361]"/></div><div role="listbox" className="max-h-56 overflow-y-auto p-1">{filtered.length ? filtered.map(book => <button key={book.id} type="button" role="option" aria-selected={String(book.id) === value} onClick={() => { onChange(String(book.id)); setSearch(""); setOpen(false); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-xs font-normal text-[#493840] hover:bg-[#faf5f7]"><span>{book.code ? `${book.code} · ` : ""}{book.title}{book.publisher ? ` · ${book.publisher}` : ""}</span><span className="shrink-0 text-[#8b747e]">tồn {book.stock}</span></button>) : <p className="px-3 py-3 text-xs text-[#96848d]">Không tìm thấy sách phù hợp.</p>}</div></div>}
  </div>;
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

export default function BooksPanel({ mode, canManage, canSell, canDelete=false, userName="" }: { mode: "catalog" | "receive" | "sell"; canManage: boolean; canSell: boolean; canDelete?: boolean; userName?:string }) {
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
  const [saleLines, setSaleLines] = useState<Array<{bookId:string;quantity:string;unitPrice:string}>>([{bookId:"",quantity:"1",unitPrice:""}]);
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<Sale|null>(null);
  const [saleBuyerName, setSaleBuyerName] = useState("");
  const [salePaymentMethod, setSalePaymentMethod] = useState("cash");
  const [salesQuery, setSalesQuery] = useState("");
  const [salesPage, setSalesPage] = useState(1);
  const [receiptPage, setReceiptPage] = useState(1);
  const [salesTab, setSalesTab] = useState<"all"|"today">("all");
  const [reportFrom, setReportFrom] = useState(todayDmY);
  const [reportTo, setReportTo] = useState(todayDmY);
  const [appliedReportRange, setAppliedReportRange] = useState<{from:string;to:string}|null>(null);
  const [receiveLines, setReceiveLines] = useState<Array<{bookId:string;quantity:string;unitCost:string}>>([{bookId:"",quantity:"1",unitCost:""}]);
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [receiveSupplier, setReceiveSupplier] = useState("");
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
  useEffect(() => { setSalesPage(1); }, [salesQuery, salesTab]);
  useEffect(() => { setReceiptPage(1); }, [receipts.length]);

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
  const catalogPage = usePagedList(visible, `${query}|${filter}`);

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
    const form = event.currentTarget;
    setError("");
    const data = Object.fromEntries(new FormData(form).entries());
    const lines=receiveLines.map(line=>({bookId:Number(line.bookId),quantity:Number(line.quantity),unitCost:Number(line.unitCost)}));
    if(lines.some(line=>!line.bookId||!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unitCost)||line.unitCost<0)){setError("Vui lòng chọn sách và nhập số lượng, giá hợp lệ cho từng dòng.");return;}
    const dateMatch=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(data.receivedOn||""));
    if(!dateMatch){setError("Ngày nhập phải theo định dạng dd/mm/yyyy.");return;}
    const [,day,month,year]=dateMatch;
    const checkedDate=new Date(Number(year),Number(month)-1,Number(day));
    if(checkedDate.getFullYear()!==Number(year)||checkedDate.getMonth()!==Number(month)-1||checkedDate.getDate()!==Number(day)){setError("Ngày nhập không hợp lệ.");return;}
    const isoDate=`${year}-${month}-${day}`;
    setBusy(true);
    try {
      await request("/api/books", { method: "POST", body: JSON.stringify({ action: "receive", lines, receivedOn: isoDate, supplier: data.supplier }) });
      form.reset();
      setReceiveLines([{bookId:"",quantity:"1",unitCost:""}]);
      setReceiveSupplier("");
      setReceiveModalOpen(false);
      setSaleModalOpen(false);
      setSaleBuyerName("");
      setSalePaymentMethod("cash");
      setReceiveDate(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date()));
      const totalQuantity=lines.reduce((sum,line)=>sum+line.quantity,0);
      setMessage(`Đã nhập ${totalQuantity} cuốn trong ${lines.length} dòng của phiếu.`);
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

  async function removeSale(sale: Sale) {
    const siblings=sale.saleCode?sales.filter(item=>item.saleCode===sale.saleCode):[sale];
    const quantity=siblings.reduce((sum,item)=>sum+Number(item.quantity),0);
    if (!canDelete || !window.confirm(`Xóa phiếu ${sale.saleCode||`BS-${String(sale.id).padStart(6,"0")}`} (${siblings.length} dòng, ${quantity} cuốn) và trả sách về tồn kho?`)) return;
    setError("");
    try {
      await request("/api/books", { method: "DELETE", body: JSON.stringify({ action: "delete_sale", id: sale.id, saleCode: sale.saleCode || "" }) });
      setMessage("Đã xóa phiếu bán và trả sách về tồn kho.");
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể xóa phiếu bán."); }
  }

  async function sell(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const lines=saleLines.map(line=>({bookId:Number(line.bookId),quantity:Number(line.quantity),unitPrice:Number(line.unitPrice)}));
    if(lines.some(line=>!line.bookId||!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unitPrice)||line.unitPrice<0)){setError("Chọn sách và nhập số lượng, đơn giá cho từng dòng.");return;}
    const needed=new Map<number,number>();
    for(const line of lines)needed.set(line.bookId,(needed.get(line.bookId)??0)+line.quantity);
    for(const [bookId,quantity] of needed){const book=books.find(item=>item.id===bookId);if(!book||book.stock<quantity){setError(`Tồn kho không đủ cho ${book?.title??"sách đã chọn"}.`);return;}}
    const printWindow=window.open("","_blank","width=820,height=900");
    setBusy(true);setError("");
    try {
      const result=await request<{ok:boolean;saleCode:string}>("/api/books", { method: "POST", body: JSON.stringify({ action: "sell", lines, buyerName: saleBuyerName, paymentMethod: salePaymentMethod }) });
      const printed: Sale[]=lines.map((line,index)=>{const book=books.find(item=>item.id===line.bookId);return {id:index+1,title:book?.title??"",buyerName:saleBuyerName,quantity:line.quantity,unitPrice:line.unitPrice,paymentMethod:salePaymentMethod,saleCode:result.saleCode,soldAt:new Date().toISOString()};});
      if(printWindow)printSale(printed[0],printed,printWindow);
      else setError("Đã lưu phiếu, nhưng trình duyệt chặn cửa sổ in. Hãy cho phép pop-up để xem phiếu ngay sau khi lưu.");
      setSaleLines([{bookId:"",quantity:"1",unitPrice:""}]);
      setSaleBuyerName("");
      setSalePaymentMethod("cash");
      setSaleModalOpen(false);
      setMessage("Đã ghi nhận phiếu bán và trừ tồn kho.");
      await reload();
    } catch (err) {
      printWindow?.close();
      setError(err instanceof Error ? err.message : "Không thể ghi nhận bán sách.");
    } finally { setBusy(false); }
  }

  function printSale(sale: Sale, lines: Sale[] = sales.filter(item => sale.saleCode ? item.saleCode === sale.saleCode : item.id === sale.id), popup: Window | null = window.open("","_blank","width=820,height=900")) {
    if(!popup){setError("Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up rồi thử lại.");return;}
    const safe=(value:unknown)=>String(value??"").replace(/[&<>\"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"} as Record<string,string>)[char]!);
    const rows=lines.length?lines:[sale];
    const total=rows.reduce((sum,item)=>sum+Number(item.quantity)*Number(item.unitPrice),0);
    popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu bán sách BS-${String(sale.id).padStart(6,"0")}</title><style>*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#30232a;margin:32px auto;max-width:760px;line-height:1.45}header{position:relative;border-bottom:2px solid #871827;padding-bottom:14px;padding-right:130px}header h1{font-size:17px;letter-spacing:.4px;color:#871827;margin:0 0 4px}header p{margin:2px 0;font-size:12px}.receipt-no{position:absolute;right:0;top:0;text-align:right;font-size:11px}.receipt-no b{display:block;font-size:13px;margin-top:3px}h2{text-align:center;color:#871827;letter-spacing:1px;font-size:22px;margin:24px 0 2px}.date{text-align:center;color:#74666c;margin:0 0 20px}.meta{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;row-gap:0;margin-bottom:20px}.meta p{margin:0;padding:7px 0;border-bottom:1px dotted #c9bdc1}table{width:100%;border-collapse:collapse}th,td{padding:9px 10px;border:1px solid #d8cdd1;text-align:left}th{background:#f8f1f3;font-size:12px}td:last-child,th:last-child{text-align:right;white-space:nowrap}.total{text-align:right;margin-top:16px;font-size:18px;font-weight:bold;color:#871827}.sign{display:flex;justify-content:space-between;text-align:center;margin-top:40px;min-height:130px;break-inside:avoid;page-break-inside:avoid}.sign div{width:46%;font-weight:bold;min-height:125px}.sign small{display:block;font-weight:normal;font-style:italic;color:#74666c}.seller-name{display:block;margin-top:60px;color:#30232a;font-weight:normal;font-style:normal}.print{display:block;margin:24px auto;padding:10px 18px;border:0;border-radius:6px;background:#871827;color:white}@media print{body{margin:0 auto}.print{display:none}.sign{break-inside:avoid;page-break-inside:avoid}}</style></head><body><header><h1>CÔNG TY TNHH TIN HỌC NGOẠI NGỮ HẠNH PHÚC</h1><p>Trung tâm Ngoại ngữ Tin học Phúc An - Bliss Center</p><p>Đ/c: 231 ấp Thới Hòa, xã Hòa Bình, tỉnh Vĩnh Long</p><p>ĐT: 0779 447 816 &nbsp; | &nbsp; MST: 1501172530</p><div class="receipt-no">Mã phiếu<b>BS-${String(sale.id).padStart(6,"0")}</b></div></header><h2>PHIẾU BÁN SÁCH</h2><p class="date">Ngày lập: ${safe(new Date(sale.soldAt).toLocaleString("vi-VN"))}</p><div class="meta"><p>Người mua: <b>${safe(sale.buyerName||"")}</b></p><p>Thanh toán: <b>${safe(paymentLabels[sale.paymentMethod||"cash"]||"Tiền mặt")}</b></p><p>Nhân viên lập: <b>${safe(userName)}</b></p></div><table><thead><tr><th>Nội dung</th><th>Số lượng</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>${rows.map(item=>`<tr><td>${safe(item.title)}</td><td>${item.quantity}</td><td>${money(item.unitPrice)}</td><td>${money(Number(item.quantity)*Number(item.unitPrice))}</td></tr>`).join("")}</tbody></table><p class="total">Tổng thanh toán: ${money(total)}</p><div class="sign"><div>Người mua<small>(Ký và ghi rõ họ tên)</small></div><div>Người bán<small>(Ký và ghi rõ họ tên)</small><strong class="seller-name">${safe(userName)}</strong></div></div><button class="print" onclick="window.print()">In phiếu</button></body></html>`);
    popup.document.write("<style>@page{size:A4;margin:15mm}@media print{body{max-width:none;width:auto;margin:0 auto}}</style>");
    popup.document.close();
  }

  const catalogBooks = books.filter(book => book.status !== "inactive");
  if (mode === "receive") {
    const receiptPageCount=Math.max(1, Math.ceil(receipts.length / 10));
    const receiptCurrent=Math.min(receiptPage, receiptPageCount);
    const receiptRows=receipts.slice((receiptCurrent - 1) * 10, receiptCurrent * 10);
    const receiptQuantity=receiveLines.reduce((sum,line)=>sum+(Number(line.quantity)||0),0);
    const receiptTotal=receiveLines.reduce((sum,line)=>sum+(Number(line.quantity)||0)*(Number(line.unitCost)||0),0);
    return <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eee7ea] bg-white p-5"><div><h2 className="text-lg font-bold text-[#30232a]">Phiếu nhập sách</h2><p className="mt-1 text-sm text-[#887780]">Tạo và theo dõi các phiếu nhập sách nhiều mặt hàng.</p></div><button type="button" onClick={()=>{setError("");setReceiveModalOpen(true);}} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-4 text-sm font-semibold text-white"><PackagePlus size={16}/>Tạo phiếu nhập</button></div>
      {receiveModalOpen&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-[#24171d]/55 p-3 sm:p-6" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)setReceiveModalOpen(false);}}><div role="dialog" aria-modal="true" aria-labelledby="book-receive-title" className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-[#fcfafb] shadow-2xl"><div className="flex items-center justify-between bg-[#871827] px-5 py-4 text-white"><div><h2 id="book-receive-title" className="text-lg font-bold">Tạo phiếu nhập sách</h2><p className="mt-1 text-sm text-white/75">{receiveLines.length} dòng hàng · Thông tin áp dụng chung cho phiếu</p></div><button type="button" aria-label="Đóng" onClick={()=>setReceiveModalOpen(false)} className="rounded-lg px-3 py-2 text-lg hover:bg-white/10">×</button></div><form onSubmit={receiveStock} className="overflow-visible">
        <div className="border-b border-[#f0eaed] px-5 py-4"><h3 className="font-bold text-[#493b42]">Thông tin phiếu</h3><p className="mt-1 text-xs text-[#96848d]">Các thông tin này sẽ được áp dụng cho toàn bộ sách bên dưới.</p><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Nhà cung cấp<input name="supplier" type="text" maxLength={255} value={receiveSupplier} onChange={event=>setReceiveSupplier(event.target.value)} className={input} placeholder="Tên nhà cung cấp"/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Ngày nhập<input name="receivedOn" type="text" inputMode="numeric" autoComplete="off" maxLength={10} required placeholder="dd/mm/yyyy" value={receiveDate} onChange={event=>{const digits=event.target.value.replace(/\D/g,"").slice(0,8);const formatted=digits.length<=2?digits:digits.length<=4?`${digits.slice(0,2)}/${digits.slice(2)}`:`${digits.slice(0,2)}/${digits.slice(2,4)}/${digits.slice(4)}`;setReceiveDate(formatted);}} className={input}/></label></div></div>
        <div className="p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-[#493b42]">Danh sách sách nhập</h3><p className="mt-1 text-xs text-[#96848d]">Chọn sách, số lượng và giá nhập cho từng dòng.</p></div><button type="button" onClick={()=>setReceiveLines(lines=>[...lines,{bookId:"",quantity:"1",unitCost:""}])} className="inline-flex items-center gap-1.5 rounded-lg border border-[#eadfe4] px-3 py-2 text-xs font-semibold text-[#871827]">+ Thêm sách</button></div><div className="space-y-2">{receiveLines.map((line,index)=><div key={index} className="grid items-end gap-3 rounded-xl bg-[#fcfafb] p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]"><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Sách *<SearchableBookDropdown books={catalogBooks} value={line.bookId} onChange={bookId=>setReceiveLines(lines=>lines.map((item,i)=>i===index?{...item,bookId}:item))}/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Số lượng<input type="number" min="1" required value={line.quantity} onChange={event=>setReceiveLines(lines=>lines.map((item,i)=>i===index?{...item,quantity:event.target.value}:item))} className={input}/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Giá nhập<input type="number" min="0" required value={line.unitCost} onChange={event=>setReceiveLines(lines=>lines.map((item,i)=>i===index?{...item,unitCost:event.target.value}:item))} className={input}/></label><button type="button" disabled={receiveLines.length===1} onClick={()=>setReceiveLines(lines=>lines.filter((_,i)=>i!==index))} className="h-10 rounded-lg px-3 text-xs font-semibold text-[#a23848] hover:bg-[#f9edef] disabled:opacity-30">Xóa dòng</button></div>)}</div>{!catalogBooks.length&&<p className="mt-3 text-sm text-[#887780]">Chưa có sách trong danh mục. Hãy thêm sách ở mục Danh mục sách trước.</p>}</div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#f0eaed] bg-[#fcfafb] px-5 py-4"><div className="flex gap-8"><div><p className="text-xs text-[#887780]">Tổng đầu sách</p><p className="font-bold">{receiveLines.length} dòng · {receiptQuantity} cuốn</p></div><div><p className="text-xs text-[#887780]">Tổng tiền nhập</p><p className="font-bold text-[#871827]">{money(receiptTotal)}</p></div></div><button disabled={!canManage||busy||!receiveLines.every(line=>line.bookId)} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#871827] px-5 text-sm font-semibold text-white disabled:opacity-50"><PackagePlus size={16}/>{busy?"Đang lưu…":"Lưu phiếu nhập"}</button></div>
      </form></div></div>}
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Lịch sử nhập sách</h2><p className="mt-1 text-xs text-[#96848d]">Các dòng có cùng mã phiếu thuộc cùng một lần nhập.</p></header>{receipts.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY / MÃ PHIẾU</th><th className="px-3 py-3">SÁCH</th><th className="px-3 py-3 text-right">SỐ LƯỢNG</th><th className="px-3 py-3 text-right">GIÁ NHẬP</th><th className="px-3 py-3">NHÀ CUNG CẤP</th><th className="px-5 py-3">NGƯỜI NHẬP</th></tr></thead><tbody>{receiptRows.map(row => <tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3"><div>{new Date(`${row.receivedOn}T12:00:00`).toLocaleDateString("vi-VN")}</div>{row.receiptCode&&<div className="text-xs text-[#96848d]">{row.receiptCode}</div>}</td><td className="px-3 py-3 font-semibold">{row.title}</td><td className="px-3 py-3 text-right font-semibold">{row.quantity}</td><td className="px-3 py-3 text-right">{money(row.unitCost)}</td><td className="px-3 py-3">{row.supplier||"—"}</td><td className="px-5 py-3 text-[#96848d]">{row.receivedBy}</td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Chưa có phiếu nhập.</p>}{receipts.length>10&&<div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0eaed] px-5 py-3 text-xs text-[#6c5962]"><span>{(receiptCurrent-1)*10+1}–{Math.min(receiptCurrent*10,receipts.length)} / {receipts.length}</span><div className="flex gap-1"><button type="button" disabled={receiptCurrent<=1} onClick={()=>setReceiptPage(receiptCurrent-1)} className="h-8 rounded-lg border border-[#eadfe4] px-3 font-semibold disabled:opacity-40">Trước</button><button type="button" disabled={receiptCurrent>=receiptPageCount} onClick={()=>setReceiptPage(receiptCurrent+1)} className="h-8 rounded-lg border border-[#eadfe4] px-3 font-semibold disabled:opacity-40">Sau</button></div></div>}</section>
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
        {visible.length ? <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.06em] text-[#9b8790]"><tr><th className="px-5 py-3">MÃ</th><th className="px-3 py-3">TÊN SÁCH</th><th className="px-3 py-3">NHÀ XUẤT BẢN</th><th className="px-3 py-3 text-right">TỒN</th><th className="px-3 py-3">TÌNH TRẠNG</th>{canManage && <th className="px-5 py-3 text-right">THAO TÁC</th>}</tr></thead><tbody>{catalogPage.rows.map(book => {
          const level = book.status === "inactive" ? "Ngưng" : book.stock <= 0 ? "Hết hàng" : book.stock <= LOW ? "Sắp hết" : "Đủ hàng";
          const tone = level === "Đủ hàng" ? "bg-[#e7f3ec] text-[#347958]" : level === "Sắp hết" ? "bg-[#fff5df] text-[#9a6a13]" : level === "Hết hàng" ? "bg-[#fff0eb] text-[#b65d48]" : "bg-[#f4f1f2] text-[#7b6971]";
          return <tr key={book.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3 font-semibold">{book.code || "—"}</td><td className="px-3 py-3 font-semibold">{book.title}</td><td className="px-3 py-3">{book.publisher || "—"}</td><td className="px-3 py-3 text-right text-base font-bold">{book.stock}</td><td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${tone}`}>{level}</span></td>{canManage && <td className="px-5 py-3 text-right"><button onClick={() => setEditor(book)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[#705763] hover:bg-[#f6f2f4]">Sửa</button><button onClick={() => void toggleStatus(book)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{book.status === "inactive" ? "Mở lại" : "Ngưng"}</button></td>}</tr>;
        })}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">Không có mặt hàng phù hợp bộ lọc.</p>}{catalogPage.pager}
      </section>
      {editor && <div className="fixed inset-0 z-50 grid place-items-center bg-[#24151d]/45 p-4" onMouseDown={event => { if (event.target === event.currentTarget) setEditor(null); }}><form onSubmit={saveBook} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 className="font-bold">{editing ? "Sửa mặt hàng" : "Thêm mặt hàng"}</h2><button type="button" onClick={() => setEditor(null)} aria-label="Đóng"><X size={18}/></button></div><div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs font-semibold">Mã sách<input name="code" required defaultValue={editing?.code} className={input}/></label><label className="grid gap-1 text-xs font-semibold">Tên sách<input name="title" required defaultValue={editing?.title} className={input}/></label><label className="grid gap-1 text-xs font-semibold sm:col-span-2">Nhà xuất bản<input name="publisher" required defaultValue={editing?.publisher} className={input}/></label></div><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setEditor(null)} className="h-10 rounded-lg border px-4 text-sm">Hủy</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-sm font-semibold text-white">{busy ? "Đang lưu…" : "Lưu kho"}</button></div></form></div>}
      </>}
    </div>;
  }

  const todaySales = sales.filter(sale => new Date(sale.soldAt).toDateString() === new Date().toDateString());
  const salesInRange = appliedReportRange ? sales.filter(sale => {
    const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(sale.soldAt));
    return localDay >= appliedReportRange.from && localDay <= appliedReportRange.to;
  }) : [];
  const reportTotal = salesInRange.reduce((sum, sale) => sum + Number(sale.quantity) * Number(sale.unitPrice), 0);
  const reportDays = [...salesInRange.reduce((map, sale) => {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(sale.soldAt));
    const method = sale.paymentMethod && paymentLabels[sale.paymentMethod] ? sale.paymentMethod : "";
    const key = `${day}|${method}`;
    const item = map.get(key) ?? { day, method, count: 0, quantity: 0, total: 0 };
    item.count += 1; item.quantity += Number(sale.quantity); item.total += Number(sale.quantity) * Number(sale.unitPrice); map.set(key, item); return map;
  }, new Map<string, {day:string;method:string;count:number;quantity:number;total:number}>()).values()].sort((a,b)=>b.day.localeCompare(a.day)||a.method.localeCompare(b.method));
  const visibleSales = sales.filter(sale => {
    if (salesTab === "today" && !todaySales.some(item => item.id === sale.id)) return false;
    const term = salesQuery.trim().toLocaleLowerCase("vi-VN");
    return !term || `${sale.title} ${sale.buyerName ?? ""} ${sale.saleCode ?? ""} ${sale.id}`.toLocaleLowerCase("vi-VN").includes(term);
  });
  const salesPageCount = Math.max(1, Math.ceil(visibleSales.length / 10));
  const salesCurrent = Math.min(salesPage, salesPageCount);
  const salesRows = visibleSales.slice((salesCurrent - 1) * 10, salesCurrent * 10);
  return <div className="space-y-5">{error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}{message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <header className="flex flex-wrap items-center gap-3 border-b border-[#f0eaed] px-5 py-4"><div className="mr-auto"><h2 className="font-bold">Phiếu bán sách</h2><p className="mt-1 text-xs text-[#96848d]">{visibleSales.length}/{sales.length} giao dịch</p></div><label className="relative block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a68e98]"/><input value={salesQuery} onChange={event=>setSalesQuery(event.target.value)} placeholder="Tìm sách, người mua, mã phiếu" aria-label="Tìm giao dịch sách" className="h-9 w-64 rounded-lg border border-[#eadfe4] bg-white pl-9 pr-3 text-xs outline-none focus:border-[#c77682]"/></label><button onClick={()=>void reload()} aria-label="Tải lại" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={14}/></button><button onClick={()=>{setError("");setSaleModalOpen(true)}} disabled={!canSell||!catalogBooks.some(book=>book.stock>0)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white disabled:opacity-50"><ShoppingCart size={14}/>Tạo phiếu bán</button></header>
      <div className="flex gap-2 border-b border-[#f0eaed] px-5 py-3"><button onClick={()=>setSalesTab("all")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${salesTab==="all"?"bg-[#f8e8eb] text-[#871827]":"text-[#806d76] hover:bg-[#fbf7f9]"}`}>Tất cả <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{sales.length}</span></button><button onClick={()=>setSalesTab("today")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${salesTab==="today"?"bg-[#eaf5ee] text-[#3b7959]":"text-[#806d76] hover:bg-[#fbf7f9]"}`}>Hôm nay <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{todaySales.length}</span></button></div>
      <form className="grid gap-3 border-b border-[#f0eaed] bg-[#fcfafb] p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end" onSubmit={event=>{event.preventDefault();const from=toIsoDate(reportFrom),to=toIsoDate(reportTo);if(!from||!to){setError("Nhập ngày theo định dạng dd/mm/yyyy.");return;}if(from>to){setError("Ngày bắt đầu không thể sau ngày kết thúc.");return;}setError("");setAppliedReportRange({from,to});}}><ReportDateField label="Từ ngày" value={reportFrom} onChange={setReportFrom}/><ReportDateField label="Đến ngày" value={reportTo} onChange={setReportTo}/><button className="h-9 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white">Xem báo cáo</button>{appliedReportRange&&<button type="button" onClick={()=>{const lines=[["Ngày","Hình thức thanh toán","Số phiếu","Số lượng","Tổng tiền bán"],...reportDays.map(day=>[day.day.split("-").reverse().join("/"),paymentLabels[day.method]||"",day.count,day.quantity,day.total]),["Tổng cộng","",salesInRange.length,salesInRange.reduce((sum,sale)=>sum+Number(sale.quantity),0),reportTotal]];const csv="\uFEFF"+lines.map(line=>line.map(cell=>`"${String(cell).replaceAll('"','""')}"`).join(",")).join("\r\n");const link=document.createElement("a");link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));link.download=`bao-cao-ban-sach-${appliedReportRange.from}-${appliedReportRange.to}.csv`;link.click();URL.revokeObjectURL(link.href);}} className="h-9 rounded-lg border border-[#eadfe4] bg-white px-4 text-xs font-semibold text-[#705763]">Xuất file</button>}</form>
      {appliedReportRange&&<div className="border-b border-[#f0eaed] px-5 py-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Báo cáo bán theo ngày</h3><article className="rounded-xl bg-[#fcfafb] px-4 py-2"><span className="text-[11px] text-[#806d76]">Tổng tiền bán · {salesInRange.length} phiếu</span><strong className="ml-3 text-lg font-bold text-[#871827]">{money(reportTotal)}</strong></article></div>{reportDays.length?<div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-3 py-2">NGÀY</th><th className="px-3 py-2">HÌNH THỨC THANH TOÁN</th><th className="px-3 py-2 text-right">SỐ PHIẾU</th><th className="px-3 py-2 text-right">SỐ LƯỢNG</th><th className="px-3 py-2 text-right">TỔNG TIỀN BÁN</th></tr></thead><tbody>{reportDays.map(day=><tr key={`${day.day}-${day.method}`} className="border-t border-[#f3edf0]"><td className="px-3 py-2.5">{day.day.split("-").reverse().join("/")}</td><td className="px-3 py-2.5">{paymentLabels[day.method]||""}</td><td className="px-3 py-2.5 text-right">{day.count}</td><td className="px-3 py-2.5 text-right">{day.quantity}</td><td className="px-3 py-2.5 text-right font-semibold text-[#871827]">{money(day.total)}</td></tr>)}</tbody></table></div>:<p className="text-xs text-[#96848d]">Không có giao dịch trong khoảng ngày đã chọn.</p>}</div>}
      {visibleSales.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.06em] text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY BÁN / MÃ PHIẾU</th><th className="px-4 py-3">SÁCH</th><th className="px-4 py-3">NGƯỜI MUA</th><th className="px-4 py-3 text-right">SỐ LƯỢNG</th><th className="px-4 py-3 text-right">THÀNH TIỀN</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{salesRows.map(sale=><tr key={sale.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><span className="block">{new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(sale.soldAt))}</span><span className="mt-0.5 block text-[10px] text-[#a18c95]">{sale.saleCode||`BS-${String(sale.id).padStart(6,"0")}`}</span></td><td className="px-4 py-3.5 font-medium">{sale.title}</td><td className="px-4 py-3.5">{sale.buyerName||"Khách mua"}{paymentLabels[sale.paymentMethod||""]&&<span className="mt-0.5 block text-[10px] text-[#a18c95]">{paymentLabels[sale.paymentMethod||""]}</span>}</td><td className="px-4 py-3.5 text-right">{sale.quantity}</td><td className="px-4 py-3.5 text-right font-bold text-[#871827]">{money(sale.quantity*sale.unitPrice)}</td><td className="px-4 py-3.5 text-right">{canSell&&<button onClick={()=>{setEditingSale(sale);setError("")}} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa</button>}<button onClick={()=>printSale(sale)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#53657c] hover:bg-[#f3f5f8]">In phiếu</button>{canDelete&&<button onClick={()=>void removeSale(sale)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#a23848] hover:bg-[#fff4f4]">Xóa</button>}</td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-[#887780]">{salesQuery.trim()?"Không tìm thấy giao dịch phù hợp.":salesTab==="today"?"Hôm nay chưa có giao dịch bán sách.":"Chưa ghi nhận giao dịch. Tạo phiếu để bắt đầu bán sách."}</p>}{visibleSales.length>10&&<div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0eaed] px-5 py-3 text-xs text-[#6c5962]"><span>{(salesCurrent-1)*10+1}–{Math.min(salesCurrent*10,visibleSales.length)} / {visibleSales.length}</span><div className="flex gap-1"><button type="button" disabled={salesCurrent<=1} onClick={()=>setSalesPage(salesCurrent-1)} className="h-8 rounded-lg border border-[#eadfe4] px-3 font-semibold disabled:opacity-40">Trước</button><button type="button" disabled={salesCurrent>=salesPageCount} onClick={()=>setSalesPage(salesCurrent+1)} className="h-8 rounded-lg border border-[#eadfe4] px-3 font-semibold disabled:opacity-40">Sau</button></div></div>}
    </section>
    {editingSale&&<div className="fixed inset-0 z-50 grid place-items-center bg-[#24151d]/45 p-4" onMouseDown={event=>{if(event.target===event.currentTarget)setEditingSale(null)}}><section role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">BS-{String(editingSale.id).padStart(6,"0")}</p><h2 className="mt-1 text-lg font-bold">Sửa phiếu bán</h2></div><button className="rounded-lg p-2 text-[#856f7a]" onClick={()=>setEditingSale(null)} aria-label="Đóng"><X size={18}/></button></div><form className="space-y-4 p-5" onSubmit={async event=>{event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget).entries());setBusy(true);setError("");try{await request("/api/books",{method:"PATCH",body:JSON.stringify({action:"update_sale",id:editingSale.id,buyerName:data.buyerName||"",unitPrice:Number(data.unitPrice),paymentMethod:data.paymentMethod})});setMessage("Đã cập nhật phiếu bán.");setEditingSale(null);await reload();}catch(e){setError(e instanceof Error?e.message:"Không thể sửa phiếu bán.");}finally{setBusy(false);}}}><p className="text-sm text-[#6c5962]">{editingSale.title} · {editingSale.quantity} cuốn</p><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Người mua<input name="buyerName" defaultValue={editingSale.buyerName??""} maxLength={255} className={input} placeholder="Tên người mua"/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Đơn giá bán (₫)<input name="unitPrice" type="number" min="0" required defaultValue={editingSale.unitPrice} className={input}/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Hình thức thanh toán<select name="paymentMethod" defaultValue={editingSale.paymentMethod||"cash"} className={input}><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select></label><div className="flex justify-end gap-2"><button type="button" onClick={()=>setEditingSale(null)} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Hủy</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">Lưu phiếu</button></div></form></section></div>}
    {saleModalOpen&&<div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event=>{if(event.target===event.currentTarget)setSaleModalOpen(false)}}><section role="dialog" aria-modal="true" aria-labelledby="book-sale-title" className="my-4 w-full max-w-3xl overflow-visible rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Bán sách</p><h2 id="book-sale-title" className="mt-1 text-lg font-bold text-[#33242b]">Tạo phiếu bán sách</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={()=>setSaleModalOpen(false)} aria-label="Đóng"><X size={18}/></button></div>
    <form onSubmit={sell} className="space-y-4 p-5 sm:p-6">
      <div className="flex items-center justify-between"><span className="text-xs font-semibold text-[#6c5962]">Sách trong phiếu</span><button type="button" onClick={()=>setSaleLines(lines=>[...lines,{bookId:"",quantity:"1",unitPrice:""}])} className="rounded-lg border border-[#eadfe4] px-3 py-1.5 text-xs font-semibold text-[#871827]">+ Thêm sách</button></div>
      <div className="space-y-2">{saleLines.map((line,index)=><div key={index} className="grid items-end gap-2 rounded-xl bg-[#fcfafb] p-3 sm:grid-cols-[1.6fr_.7fr_.8fr_auto]"><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Sách *<SearchableBookDropdown books={catalogBooks.filter(book=>book.stock>0)} value={line.bookId} onChange={bookId=>{const book=books.find(item=>String(item.id)===bookId);setSaleLines(lines=>lines.map((item,i)=>i===index?{...item,bookId,unitPrice:item.unitPrice||String(book?.salePrice||0)}:item));}}/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Số lượng<input type="number" min="1" required value={line.quantity} onChange={event=>setSaleLines(lines=>lines.map((item,i)=>i===index?{...item,quantity:event.target.value}:item))} className={input}/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Đơn giá<input type="number" min="0" required value={line.unitPrice} onChange={event=>setSaleLines(lines=>lines.map((item,i)=>i===index?{...item,unitPrice:event.target.value}:item))} className={input}/></label><button type="button" disabled={saleLines.length===1} onClick={()=>setSaleLines(lines=>lines.filter((_,i)=>i!==index))} className="h-10 rounded-lg px-2 text-xs font-semibold text-[#a23848] disabled:opacity-30">Xóa</button></div>)}</div>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Người mua<input name="buyerName" type="text" maxLength={255} value={saleBuyerName} onChange={event=>setSaleBuyerName(event.target.value)} className={input} placeholder="Nhập tên người mua (không bắt buộc)"/></label>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Hình thức thanh toán<select value={salePaymentMethod} onChange={event=>setSalePaymentMethod(event.target.value)} className={input}><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select></label>
      <div className="flex justify-between border-t border-dashed border-[#e9dfe4] pt-3"><span className="text-sm font-semibold text-[#3d3036]">Tổng thanh toán</span><strong className="text-lg text-[#871827]">{money(saleLines.reduce((sum,line)=>sum+Math.max(0,Number(line.quantity)||0)*Math.max(0,Number(line.unitPrice)||0),0))}</strong></div>
      {!catalogBooks.length && <p className="text-sm text-[#887780]">Chưa có sách trong danh mục.</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={()=>setSaleModalOpen(false)} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Hủy</button><button disabled={!canSell||busy||saleLines.some(line=>!line.bookId)} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy?"Đang lưu…":"Xác nhận bán"}</button></div>
    </form></section></div>}
  </div>;
}
