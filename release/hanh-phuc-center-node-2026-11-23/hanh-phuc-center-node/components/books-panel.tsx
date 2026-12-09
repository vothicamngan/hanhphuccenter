"use client";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BookPlus, PackagePlus, RefreshCw, Search, ShoppingCart, X } from "lucide-react";

type Book = { id: number; title: string; code: string; publisher: string; stock: number; costPrice: number; salePrice: number; status: string };
type Sale = { id: number; title: string; studentName: string | null; quantity: number; unitPrice: number; soldAt: string };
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

export default function BooksPanel({ mode, canManage, canSell }: { mode: "catalog" | "receive" | "sell"; canManage: boolean; canSell: boolean }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [monthly, setMonthly] = useState<MonthlyRow[]>([]);
  const [tab, setTab] = useState<"stock" | "month">("stock");
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7));
  const [students, setStudents] = useState<Array<{ id: number; fullName: string; code: string }>>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "low" | "out" | "inactive">("all");
  const [editor, setEditor] = useState<Book | "new" | null>(null);

  const reload = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([
        request<{ books: Book[]; sales: Sale[]; receipts?: Receipt[]; monthly?: MonthlyRow[] }>(mode === "catalog" ? `/api/books?month=${encodeURIComponent(month)}` : "/api/books"),
        mode === "sell" ? request<{ students: Array<{ id: number; fullName: string; code: string }> }>("/api/students") : Promise.resolve({ students: [] }),
      ]);
      setBooks(d.books);
      setSales(d.sales);
      setReceipts(d.receipts ?? []);
      setMonthly(d.monthly ?? []);
      setStudents(s.students);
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
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(form).entries());
    const quantity = Number(data.quantity);
    try {
      await request("/api/books", { method: "POST", body: JSON.stringify({ action: "receive", bookId: Number(data.bookId), quantity, unitCost: Number(data.unitCost), receivedOn: data.receivedOn }) });
      form.reset();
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
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setError("");
    try {
      await request("/api/books", { method: "POST", body: JSON.stringify({ action: "sell", bookId: Number(data.bookId), quantity: Number(data.quantity), unitPrice: Number(data.unitPrice), studentId: data.studentId || null }) });
      form.reset();
      setMessage("Đã ghi nhận bán sách và trừ tồn kho.");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể ghi nhận bán sách.");
    }
  }

  const catalogBooks = books.filter(book => book.status !== "inactive");
  if (mode === "receive") {
    return <div className="space-y-5">
      {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
      <form onSubmit={receiveStock} className="grid gap-3 rounded-2xl border border-[#eee7ea] bg-white p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962] sm:col-span-2">Sách trong danh mục<select name="bookId" required className={input} defaultValue=""><option value="" disabled>Chọn sách</option>{catalogBooks.map(book => <option key={book.id} value={book.id}>{book.code ? `${book.code} · ` : ""}{book.title}{book.publisher ? ` · ${book.publisher}` : ""} · tồn {book.stock}</option>)}</select></label>
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Giá nhập<input name="unitCost" type="number" min="0" required className={input}/></label>
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Ngày nhập<input name="receivedOn" type="date" required className={input}/></label>
        <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Số lượng<input name="quantity" type="number" min="1" required defaultValue="1" className={input}/></label>
        <button disabled={!canManage || busy || !catalogBooks.length} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4"><PackagePlus size={15}/>Ghi phiếu nhập</button>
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
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962] sm:col-span-2">Sách trong danh mục<select name="bookId" required className={input} defaultValue=""><option value="" disabled>Chọn sách</option>{catalogBooks.map(book => <option key={book.id} value={book.id} disabled={book.stock < 1}>{book.code ? `${book.code} · ` : ""}{book.title}{book.publisher ? ` · ${book.publisher}` : ""} · còn {book.stock}</option>)}</select></label>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Số lượng<input name="quantity" type="number" min="1" required defaultValue="1" className={input}/></label>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Giá bán<input name="unitPrice" type="number" min="0" required className={input}/></label>
      <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Học viên<select name="studentId" className={input}><option value="">Khách mua</option>{students.map(student => <option key={student.id} value={student.id}>{student.fullName}</option>)}</select></label>
      <button disabled={!canSell || !catalogBooks.some(book => book.stock > 0)} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2 lg:col-span-4"><ShoppingCart size={15}/>Ghi phiếu bán</button>
      {!catalogBooks.length && <p className="text-sm text-[#887780] sm:col-span-2 lg:col-span-4">Chưa có sách trong danh mục.</p>}
    </form>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white"><header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Giao dịch sách gần đây</h2></header>{sales.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold text-[#9b8790]"><tr><th className="px-5 py-3">SÁCH</th><th className="px-4 py-3">HỌC VIÊN</th><th className="px-4 py-3">SỐ LƯỢNG</th><th className="px-4 py-3 text-right">THÀNH TIỀN</th></tr></thead><tbody>{sales.map(sale => <tr key={sale.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3">{sale.title}<span className="mt-1 block text-[11px] text-[#96848d]">{new Date(sale.soldAt).toLocaleDateString("vi-VN")}</span></td><td className="px-4 py-3">{sale.studentName || "Khách mua"}</td><td className="px-4 py-3">{sale.quantity}</td><td className="px-4 py-3 text-right font-semibold">{money(sale.quantity * sale.unitPrice)}</td></tr>)}</tbody></table></div> : <p className="p-6 text-sm text-[#887780]">Chưa ghi nhận giao dịch.</p>}</section>
  </div>;
}
