"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Check, CircleDollarSign, Clock3, Pencil, Plus, Printer, ReceiptText, RefreshCw, Search, X } from "lucide-react";

export type Course = { id: number; name: string; category: string; durationMonths: number; billingUnit:"month"|"session"; lessonCount:number; tuition: number; status: string };
export type Student = { id: number; code: string; fullName: string; phone: string; status: string };
type CenterClass = {id:number;code:string;name:string;courseName:string;status:string};
type TuitionRecord = { id: number; studentId: number; studentCode: string; studentName: string; studentPhone: string; courseId: number; courseName: string; classId:number|null; className:string|null; baseAmount: number; discountType: "fixed" | "percent"; discountValue: number; discountAmount: number; finalAmount: number; status: "paid" | "unpaid"; note: string; paidAt: string | null; createdAt: string };

const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
const label = "grid gap-1.5 text-xs font-semibold text-[#6c5962]";
const formatMoney = (amount: number) => `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} â‚«`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const wpConfig=(window as Window & {HP_CENTER_CONFIG?:{restUrl:string;nonce:string}}).HP_CENTER_CONFIG;
  const endpoint=wpConfig?`${wpConfig.restUrl.replace(/\/$/u,"")}${url.replace(/^\/api(?=\/|$)/u,"")}`:url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(wpConfig?{"X-WP-Nonce":wpConfig.nonce}:{}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "KhÃ´ng thá»ƒ táº£i dá»¯ liá»‡u.");
  return body as T;
}

export default function TuitionPanel({canUndoPaid=false,canManage=true}:{canUndoPaid?:boolean;canManage?:boolean}) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<TuitionRecord[]>([]);
  const [classes, setClasses] = useState<CenterClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [tuitionModal, setTuitionModal] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [paymentTab, setPaymentTab] = useState<"unpaid" | "paid">("unpaid");

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [courseData, studentData, tuitionData, classData] = await Promise.all([
        request<{ courses: Course[] }>("/api/courses"),
        request<{ students: Student[] }>("/api/students"),
        request<{ records: TuitionRecord[] }>("/api/tuition"),
        request<{ classes: CenterClass[] }>("/api/classes"),
      ]);
      setCourses(courseData.courses);
      setStudents(studentData.students);
      setRecords(tuitionData.records);
      setClasses(classData.classes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "KhÃ´ng thá»ƒ táº£i dá»¯ liá»‡u há»c phÃ­.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  const filteredRecords = useMemo(() => {
    const term = studentSearch.trim().toLocaleLowerCase("vi");
    if (!term) return records;
    return records.filter(row => `${row.studentName} ${row.studentCode} ${row.studentPhone}`.toLocaleLowerCase("vi").includes(term));
  }, [records, studentSearch]);
  const visibleRecords = useMemo(() => filteredRecords.filter(row => row.status === paymentTab), [filteredRecords, paymentTab]);
  const unpaidCount = records.filter(row => row.status === "unpaid").length;
  const paidCount = records.filter(row => row.status === "paid").length;
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3200);
    return () => clearTimeout(timer);
  }, [message]);

  const totals = useMemo(() => records.reduce((sum, row) => {
    sum.charged += Number(row.finalAmount) || 0;
    if (row.status === "paid") sum.paid += Number(row.finalAmount) || 0;
    else sum.unpaid += Number(row.finalAmount) || 0;
    return sum;
  }, { charged: 0, paid: 0, unpaid: 0 }), [records]);
  const summaryCards = [
    { Icon: CircleDollarSign, title: "Tá»•ng há»c phÃ­", amount: totals.charged, color: "text-[#871827]", background: "bg-[#f8e8eb]" },
    { Icon: Check, title: "ÄÃ£ thu", amount: totals.paid, color: "text-[#347958]", background: "bg-[#eaf5ee]" },
    { Icon: Clock3, title: "ChÆ°a thu", amount: totals.unpaid, color: "text-[#a57118]", background: "bg-[#fff5df]" },
  ];

  async function saveTuition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await request("/api/tuition", { method: "POST", body: JSON.stringify({ ...data, studentId: Number(data.studentId), courseId: Number(data.courseId), admissionId: data.admissionId ? Number(data.admissionId) : undefined, discountValue: Number(data.discountValue || 0) }) });
      setTuitionModal(false); setMessage("ÄÃ£ táº¡o phiáº¿u há»c phÃ­."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "KhÃ´ng thá»ƒ táº¡o phiáº¿u há»c phÃ­."); }
    finally { setBusy(false); }
  }

  async function togglePaid(row: TuitionRecord) {
    if (row.status === "paid" && !canUndoPaid) return;
    setError("");
    try {
      await request("/api/tuition", { method: "PATCH", body: JSON.stringify({ id: row.id, status: row.status === "paid" ? "unpaid" : "paid" }) });
      setMessage(row.status === "paid" ? "ÄÃ£ chuyá»ƒn phiáº¿u vá» chÆ°a thu." : "ÄÃ£ xÃ¡c nháº­n thu há»c phÃ­."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "KhÃ´ng thá»ƒ cáº­p nháº­t phiáº¿u há»c phÃ­."); }
  }

  function printInvoice(row: TuitionRecord) {
    const popup = window.open("", "_blank", "width=820,height=900");
    if (!popup) { setError("TrÃ¬nh duyá»‡t Ä‘ang cháº·n cá»­a sá»• in. HÃ£y cho phÃ©p pop-up rá»“i thá»­ láº¡i."); return; }
    const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string,string>)[char]!);
    const issuedAt = row.paidAt ? new Date(row.paidAt).toLocaleString("vi-VN") : new Date(row.createdAt).toLocaleString("vi-VN");
    popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>HÃ³a Ä‘Æ¡n HP-${String(row.id).padStart(6,"0")}</title><style>body{font:15px Arial,sans-serif;color:#30232a;margin:48px auto;max-width:720px}header{text-align:center;border-bottom:2px solid #871827;padding-bottom:20px}h1{color:#871827;margin:0 0 8px}h2{margin:28px 0 12px}p{margin:6px 0}.meta{display:flex;justify-content:space-between;margin-top:24px}.items{width:100%;border-collapse:collapse;margin-top:18px}.items td,.items th{padding:12px;border-bottom:1px solid #eadfe4;text-align:left}.items td:last-child,.items th:last-child{text-align:right}.total{font-size:20px;font-weight:bold;color:#871827;text-align:right;margin-top:22px}.status{text-align:right;margin-top:10px;color:#51695b}.sign{display:flex;justify-content:space-between;margin-top:60px;text-align:center}.sign div{width:42%}.print{margin:20px auto;display:block;padding:10px 18px;background:#871827;color:white;border:0;border-radius:8px}@media print{body{margin:0 auto}.print{display:none}}</style></head><body><header><h1>Háº NH PHÃšC CENTER</h1><p>HÃ“A ÄÆ N Há»ŒC PHÃ</p><p>MÃ£ hÃ³a Ä‘Æ¡n: HP-${String(row.id).padStart(6,"0")}</p></header><div class="meta"><span>Há»c viÃªn: <b>${escapeHtml(row.studentName)}</b><br>MÃ£ há»c viÃªn: ${escapeHtml(row.studentCode)}<br>Äiá»‡n thoáº¡i: ${escapeHtml(row.studentPhone || "â€”")}</span><span>KhÃ³a há»c: <b>${escapeHtml(row.courseName)}</b><br>NgÃ y láº­p: ${escapeHtml(issuedAt)}<br>Tráº¡ng thÃ¡i: ${row.status === "paid" ? "ÄÃ£ thanh toÃ¡n" : "ChÆ°a thanh toÃ¡n"}</span></div><h2>Chi tiáº¿t há»c phÃ­</h2><table class="items"><thead><tr><th>Ná»™i dung</th><th>Sá»‘ tiá»n</th></tr></thead><tbody><tr><td>Há»c phÃ­ khÃ³a ${escapeHtml(row.courseName)}</td><td>${formatMoney(row.baseAmount)}</td></tr><tr><td>Giáº£m giÃ¡ ${row.discountType === "percent" ? `(${escapeHtml(row.discountValue)}%)` : ""}</td><td>âˆ’${formatMoney(row.discountAmount)}</td></tr></tbody></table><div class="total">Tá»•ng thanh toÃ¡n: ${formatMoney(row.finalAmount)}</div><p class="status">${row.status === "paid" ? "ÄÃ£ thu tiá»n" : "ChÆ°a thu tiá»n"}</p>${row.note ? `<p>Ghi chÃº: ${escapeHtml(row.note)}</p>` : ""}<div class="sign"><div>NgÆ°á»i ná»™p tiá»n<br><br><br>(KÃ½ vÃ  ghi rÃµ há» tÃªn)</div><div>Äáº¡i diá»‡n trung tÃ¢m<br><br><br>(KÃ½ vÃ  ghi rÃµ há» tÃªn)</div></div><button class="print" onclick="window.print()">In hÃ³a Ä‘Æ¡n</button></body></html>`);
    popup.document.close();
  }

  return <div className="space-y-6">
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f0c6cc] bg-[#fff4f4] px-4 py-3 text-sm text-[#a23848]"><span className="flex-1">{error}</span><button onClick={() => setError("")} aria-label="ÄÃ³ng thÃ´ng bÃ¡o lá»—i"><X size={16}/></button></div>}
    <div className="grid gap-3 sm:grid-cols-3">
      {summaryCards.map(({ Icon, title, amount, color, background }) => <article key={title} className="flex items-center gap-3 rounded-2xl border border-[#eee7ea] bg-white p-4 shadow-[0_6px_24px_rgba(61,25,39,.035)]"><span className={`grid size-10 place-items-center rounded-xl ${background}`}><Icon size={18} className={color}/></span><div><p className="text-[11px] text-[#8b7881]">{title}</p><p className={`mt-1 text-lg font-bold ${color}`}>{formatMoney(amount)}</p></div></article>)}
    </div>

    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Phiáº¿u há»c phÃ­</h2><p className="mt-1 text-xs text-[#96848d]">{filteredRecords.length}/{records.length} phiáº¿u</p></div><div className="flex flex-wrap gap-2"><label className="relative block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a68e98]"/><input value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="TÃ¬m há»c viÃªn, mÃ£, sá»‘ Ä‘iá»‡n thoáº¡i" className="h-9 w-64 rounded-lg border border-[#eadfe4] bg-white pl-9 pr-3 text-xs outline-none focus:border-[#c77682]" aria-label="TÃ¬m há»c viÃªn trong phiáº¿u há»c phÃ­"/></label><button onClick={() => void reload()} aria-label="Táº£i láº¡i" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={14}/></button><button onClick={() => setTuitionModal(true)} disabled={!canManage||!students.some(student => student.status === "active") || !courses.some(course => course.status === "active")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white hover:bg-[#6b111e] disabled:cursor-not-allowed disabled:opacity-50"><Plus size={14}/>Táº¡o phiáº¿u</button></div></div>
      <div className="flex gap-2 border-b border-[#f0eaed] px-5 py-3"><button onClick={() => setPaymentTab("unpaid")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${paymentTab === "unpaid" ? "bg-[#fff5df] text-[#9a6a13]" : "text-[#806d76] hover:bg-[#fbf7f9]"}`}>Chá» thu <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{unpaidCount}</span></button><button onClick={() => setPaymentTab("paid")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${paymentTab === "paid" ? "bg-[#eaf5ee] text-[#3b7959]" : "text-[#806d76] hover:bg-[#fbf7f9]"}`}>ÄÃ£ thu <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{paidCount}</span></button></div>
      {visibleRecords.length ? <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">Há»ŒC VIÃŠN</th><th className="px-4 py-3">KHÃ“A Há»ŒC</th><th className="px-4 py-3 text-right">Há»ŒC PHÃ</th><th className="px-4 py-3 text-right">GIáº¢M GIÃ</th><th className="px-4 py-3 text-right">PHáº¢I THU</th><th className="px-4 py-3">TRáº NG THÃI</th><th className="px-4 py-3 text-right">THAO TÃC</th></tr></thead><tbody>{visibleRecords.map(row => <tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><span className="block font-semibold">{row.studentName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.studentCode} Â· {row.studentPhone || "ChÆ°a cÃ³ sá»‘ Ä‘iá»‡n thoáº¡i"}</span></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td><td className="px-4 py-3.5 text-right text-xs text-[#75646c]">{formatMoney(row.baseAmount)}</td><td className="px-4 py-3.5 text-right text-xs text-[#a35d36]">âˆ’{formatMoney(row.discountAmount)}<span className="mt-0.5 block text-[10px] text-[#a18c95]">{row.discountType === "percent" ? `${row.discountValue}%` : "Sá»‘ tiá»n"}</span></td><td className="px-4 py-3.5 text-right font-bold text-[#871827]">{formatMoney(row.finalAmount)}</td><td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${row.status === "paid" ? "bg-[#eaf5ee] text-[#3b7959]" : "bg-[#fff5df] text-[#9a6a13]"}`}>{row.status === "paid" ? "ÄÃ£ thu" : "ChÆ°a thu"}</span></td><td className="px-4 py-3.5 text-right"><div className="flex justify-end gap-1"><button onClick={() => printInvoice(row)} title="In hoÃ¡ Ä‘Æ¡n" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#53657c] hover:bg-[#f3f5f8]"><Printer size={13}/>In hoÃ¡ Ä‘Æ¡n</button>{row.status === "unpaid" ? <button disabled={!canManage} onClick={() => void togglePaid(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">XÃ¡c nháº­n thu</button> : canUndoPaid ? <button onClick={() => void togglePaid(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">HoÃ n tÃ¡c</button> : <span className="px-2.5 py-1.5 text-xs text-[#9a8790]">ÄÃ£ khÃ³a</span>}</div></td></tr>)}</tbody></table></div> : <div className="grid min-h-40 place-items-center p-6 text-center text-sm text-[#887780]"><div><ReceiptText size={22} className="mx-auto mb-2 text-[#a64c59]"/>{loading ? "Äang táº£i phiáº¿u há»c phÃ­â€¦" : studentSearch.trim() ? `KhÃ´ng tÃ¬m tháº¥y phiáº¿u trong má»¥c ${paymentTab === "paid" ? "ÄÃ£ thu" : "Chá» thu"}.` : paymentTab === "paid" ? "ChÆ°a cÃ³ phiáº¿u Ä‘Ã£ thu." : "ChÆ°a cÃ³ phiáº¿u chá» thu. Táº¡o phiáº¿u Ä‘á»ƒ ghi nháº­n há»c phÃ­ vÃ  khoáº£n giáº£m giÃ¡."}</div></div>}
    </section>

    {canManage&&tuitionModal && <TuitionModal courses={courses.filter(course => course.status === "active")} students={students.filter(student => student.status === "active")} classes={classes.filter(item=>item.status==="active")} busy={busy} onClose={() => setTuitionModal(false)} onSubmit={saveTuition}/>}
    {message && <div role="status" className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-2 rounded-xl bg-[#2d5444] px-4 py-3 text-sm font-medium text-white shadow-xl"><span className="grid size-6 place-items-center rounded-full bg-white/15"><Check size={14}/></span>{message}</div>}
  </div>;
}

export function CourseModal({ course, busy, onClose, onSubmit }: { course: Course | null; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="course-modal-title" className="my-4 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Danh má»¥c khÃ³a há»c</p><h2 id="course-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">{course ? "Cáº­p nháº­t khÃ³a há»c" : "ThÃªm khÃ³a há»c"}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="ÄÃ³ng"><X size={18}/></button></div><form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6"><label className={label}>TÃªn khÃ³a há»c *<input name="name" required defaultValue={course?.name ?? ""} className={input} placeholder="Tiáº¿ng Anh giao tiáº¿p"/></label><div className="grid gap-4 sm:grid-cols-2"><label className={label}>NhÃ³m khÃ³a há»c<select name="category" defaultValue={course?.category ?? "Tiáº¿ng Anh"} className={input}>{course?.category && !["Tiáº¿ng Anh", "Tiáº¿ng Trung", "Tin há»c"].includes(course.category) && <option value={course.category}>{course.category}</option>}<option value="Tiáº¿ng Anh">Tiáº¿ng Anh</option><option value="Tiáº¿ng Trung">Tiáº¿ng Trung</option><option value="Tin há»c">Tin há»c</option></select></label><label className={label}>CÃ¡ch tÃ­nh há»c phÃ­<select name="billingUnit" defaultValue={course?.billingUnit??"month"} className={input}><option value="month">Theo thÃ¡ng</option><option value="session">Theo buá»•i</option></select></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Thá»i lÆ°á»£ng (thÃ¡ng)<input name="durationMonths" type="number" min="1" step="1" required defaultValue={course?.durationMonths ?? 3} className={input}/></label><label className={label}>Sá»‘ buá»•i toÃ n khÃ³a<input name="lessonCount" type="number" min="0" step="1" defaultValue={course?.lessonCount??0} className={input}/></label></div><label className={label}>Há»c phÃ­ (â‚«) *<input name="tuition" type="number" min="0" step="1000" required defaultValue={course?.tuition ?? 0} className={input}/></label><div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Há»§y</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy ? "Äang lÆ°uâ€¦" : "LÆ°u khÃ³a há»c"}</button></div></form></section></div>;
}

export function TuitionModal({ courses, students, classes=[], busy, onClose, onSubmit, admissionId, initialStudentId, initialCourseId }: { courses: Course[]; students: Student[]; classes?:CenterClass[]; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; admissionId?: number; initialStudentId?: number; initialCourseId?: number }) {
  const [courseId, setCourseId] = useState(String(initialCourseId ?? courses[0]?.id ?? ""));
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed");
  const [discountValue, setDiscountValue] = useState("0");
  const course = courses.find(item => item.id === Number(courseId));
  const discountInput = Math.max(0, Number(discountValue) || 0);
  const discountAmount = Math.min(course?.tuition ?? 0, discountType === "percent" ? Math.round((course?.tuition ?? 0) * discountInput / 100) : Math.round(discountInput));
  const finalAmount = Math.max(0, (course?.tuition ?? 0) - discountAmount);

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="tuition-modal-title" className="my-4 w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Thu há»c phÃ­</p><h2 id="tuition-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">Táº¡o phiáº¿u há»c phÃ­</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="ÄÃ³ng"><X size={18}/></button></div><form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">{admissionId && <input type="hidden" name="admissionId" value={admissionId}/>}<label className={label}>Há»c viÃªn *<select name="studentId" required defaultValue={String(initialStudentId ?? "")} className={input}><option value="" disabled>Chá»n há»c viÃªn</option>{students.map(student => <option key={student.id} value={student.id}>{student.code} Â· {student.fullName}</option>)}</select></label><label className={label}>KhÃ³a há»c *<select name="courseId" required value={courseId} onChange={event => setCourseId(event.target.value)} className={input}><option value="" disabled>Chá»n khÃ³a há»c</option>{courses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className={label}>Gáº¯n vá»›i lá»›p há»c<select name="classId" defaultValue="" className={input}><option value="">ChÆ°a xáº¿p lá»›p</option>{classes.filter(x=>x.courseName===course?.name).map(x=><option key={x.id} value={x.id}>{x.code} Â· {x.name}</option>)}</select><span className="font-normal text-[#96848d]">Sau khi thu tiền, quản lý chỉ cần duyệt để xếp học viên vào lớp này.</span></label><div className="flex items-center justify-between rounded-xl bg-[#faf6f8] px-4 py-3"><span className="flex items-center gap-2 text-xs font-medium text-[#806d76]"><BookOpen size={15}/>Há»c phÃ­ khÃ³a há»c</span><strong className="text-sm text-[#3d3036]">{formatMoney(course?.tuition ?? 0)}</strong></div><div className="grid gap-3 sm:grid-cols-[1fr_1.2fr]"><label className={label}>Loáº¡i giáº£m giÃ¡<select name="discountType" value={discountType} onChange={event => setDiscountType(event.target.value as "fixed" | "percent")} className={input}><option value="fixed">Sá»‘ tiá»n (â‚«)</option><option value="percent">Pháº§n trÄƒm (%)</option></select></label><label className={label}>{discountType === "percent" ? "Má»©c giáº£m (%)" : "Sá»‘ tiá»n giáº£m (â‚«)"}<input name="discountValue" type="number" min="0" max={discountType === "percent" ? 100 : course?.tuition ?? 0} step="1" value={discountValue} onChange={event => setDiscountValue(event.target.value)} className={input}/></label></div><div className="space-y-2 rounded-xl border border-[#eee7ea] p-4"><div className="flex justify-between text-xs text-[#806d76]"><span>Giáº£m giÃ¡</span><span>âˆ’{formatMoney(discountAmount)}</span></div><div className="flex justify-between border-t border-dashed border-[#e9dfe4] pt-3"><span className="text-sm font-semibold text-[#3d3036]">Cáº§n thu</span><strong className="text-lg text-[#871827]">{formatMoney(finalAmount)}</strong></div></div><label className={label}>Ghi chÃº<textarea name="note" rows={2} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm outline-none focus:border-[#c77682]" placeholder="VÃ­ dá»¥: Æ°u Ä‘Ã£i Ä‘Äƒng kÃ½ sá»›m"/></label><div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Há»§y</button><button disabled={busy || !students.length || !course || discountInput > (discountType === "percent" ? 100 : course?.tuition ?? 0)} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy ? "Äang lÆ°uâ€¦" : "Táº¡o phiáº¿u há»c phÃ­"}</button></div></form></section></div>;
}
