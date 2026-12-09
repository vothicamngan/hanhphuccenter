"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Check, CircleDollarSign, Clock3, Pencil, Plus, Printer, ReceiptText, RefreshCw, Search, X } from "lucide-react";

export type Course = { id: number; name: string; category: string; durationMonths: number; billingUnit:"month"|"session"; lessonCount:number; tuition: number; status: string };
export type Student = { id: number; code: string; fullName: string; phone: string; status: string };
type CenterClass = {id:number;code:string;name:string;courseName:string;status:string};
type TuitionRecord = { id: number; studentId: number; studentCode: string; studentName: string; studentPhone: string; courseId: number; courseName: string; classId:number|null; className:string|null; baseAmount: number; discountType: "fixed" | "percent"; discountValue: number; discountAmount: number; finalAmount: number; status: "paid" | "unpaid"; paymentMethod: string; paidByName?:string|null; paidAmount?: number|null; parentName?: string|null; schedule?: string|null; duration?: string|null; paymentPlan?: string|null; amountInWords?: string|null; note: string; paidAt: string | null; createdAt: string };

const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
const label = "grid gap-1.5 text-xs font-semibold text-[#6c5962]";
const formatMoney = (amount: number) => `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const wpConfig=(window as Window & {HP_CENTER_CONFIG?:{restUrl:string;nonce:string}}).HP_CENTER_CONFIG;
  const endpoint=wpConfig?`${wpConfig.restUrl.replace(/\/$/u,"")}${url.replace(/^\/api(?=\/|$)/u,"")}`:url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(wpConfig?{"X-WP-Nonce":wpConfig.nonce}:{}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể tải dữ liệu.");
  return body as T;
}

export default function TuitionPanel({userName,canUndoPaid=false,canManage=true,canDelete=false}:{userName:string;canUndoPaid?:boolean;canManage?:boolean;canDelete?:boolean}) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<TuitionRecord[]>([]);
  const [classes, setClasses] = useState<CenterClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [tuitionModal, setTuitionModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<TuitionRecord | null>(null);
  const [studentSearch, setStudentSearch] = useState("");
  const [paymentTab, setPaymentTab] = useState<"unpaid" | "paid">("unpaid");
  const [paymentMethods, setPaymentMethods] = useState<Record<number,string>>({});
  const [collectionFrom, setCollectionFrom] = useState(() => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`;});
  const [collectionTo, setCollectionTo] = useState(() => {const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;});
  const [appliedCollectionRange, setAppliedCollectionRange] = useState<{from:string;to:string}|null>(null);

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
      setError(err instanceof Error ? err.message : "Không thể tải dữ liệu học phí.");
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
    { Icon: CircleDollarSign, title: "Tổng học phí", amount: totals.charged, color: "text-[#871827]", background: "bg-[#f8e8eb]" },
    { Icon: Check, title: "Đã thu", amount: totals.paid, color: "text-[#347958]", background: "bg-[#eaf5ee]" },
    { Icon: Clock3, title: "Chưa thu", amount: totals.unpaid, color: "text-[#a57118]", background: "bg-[#fff5df]" },
  ];
  const collectionRecords = appliedCollectionRange ? records.filter(row => row.status === "paid" && !!row.paidAt && row.paidAt.slice(0,10) >= appliedCollectionRange.from && row.paidAt.slice(0,10) <= appliedCollectionRange.to).sort((a,b)=>(b.paidAt||"").localeCompare(a.paidAt||"")) : [];
  const collectionTotals = collectionRecords.reduce((sum,row)=>{sum.total+=Number(row.finalAmount)||0;sum.count++;const method=(['cash','bank_transfer','card','other'].includes(row.paymentMethod)?row.paymentMethod:'cash') as keyof typeof sum.byMethod;sum.byMethod[method]+=Number(row.finalAmount)||0;return sum;},{total:0,count:0,byMethod:{cash:0,bank_transfer:0,card:0,other:0}});

  function exportCollectionReport() {
    const csvCell=(value:unknown)=>`"${String(value??"").replace(/"/g,'""')}"`;
    const labels:Record<string,string>={cash:"Tiền mặt",bank_transfer:"Chuyển khoản",card:"Thẻ",other:"Khác"};
    const lines=[["Ngày thu","Mã phiếu","Học viên","Mã học viên","Khóa học","Hình thức thanh toán","Số tiền","Người thu"],...collectionRecords.map(row=>[row.paidAt?.slice(0,10),`PT-${String(row.id).padStart(6,"0")}`,row.studentName,row.studentCode,row.courseName,labels[row.paymentMethod]||"Tiền mặt",row.finalAmount,row.paidByName||""]),[],["TỔNG CỘNG","Số phiếu",collectionTotals.count,"Tổng tiền",collectionTotals.total],...[...["cash","bank_transfer","card","other"] as const].map(method=>[labels[method],collectionTotals.byMethod[method]])].map(line=>line.map(csvCell).join(","));
    const blob=new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download=`bao-cao-thu-tien-${appliedCollectionRange?.from}-${appliedCollectionRange?.to}.csv`;link.click();URL.revokeObjectURL(url);
  }

  async function saveTuition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const intent = (event.nativeEvent as SubmitEvent).submitter instanceof HTMLButtonElement ? ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).dataset.intent : "create";
    let printWindow: Window | null = null;
    if (!editingRecord && (intent === "print" || intent === "confirm")) {
      printWindow = window.open("", "_blank", "width=820,height=900");
      if (!printWindow) { setError("Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up rồi thử lại."); setBusy(false); return; }
    }
    try {
      if (editingRecord) {
        await request("/api/tuition", { method: "PATCH", body: JSON.stringify({ ...data, id: editingRecord.id, action: "edit", classId: data.classId ? Number(data.classId) : null, discountValue: Number(data.discountValue || 0) }) });
        setEditingRecord(null); setMessage("Đã cập nhật phiếu học phí.");
      } else {
        const created = await request<{id:number}>("/api/tuition", { method: "POST", body: JSON.stringify({ ...data, studentId: Number(data.studentId), courseId: Number(data.courseId), admissionId: data.admissionId ? Number(data.admissionId) : undefined, discountValue: Number(data.discountValue || 0) }) });
        if (intent === "confirm") await request("/api/tuition", { method: "PATCH", body: JSON.stringify({id:created.id,status:"paid",paymentMethod:data.paymentMethod}) });
        if (printWindow) {
          const latest = await request<{records:TuitionRecord[]}>("/api/tuition");
          const createdRecord = latest.records.find(item=>item.id===created.id);
          if (createdRecord) printInvoice(createdRecord,printWindow);
        }
        setTuitionModal(false); setMessage(intent === "confirm" ? "Đã xác nhận thu và mở hóa đơn." : intent === "print" ? "Đã tạo phiếu và mở hóa đơn." : "Đã tạo phiếu học phí.");
      }
      await reload();
    } catch (err) { printWindow?.close(); setError(err instanceof Error ? err.message : editingRecord ? "Không thể cập nhật phiếu học phí." : "Không thể tạo phiếu học phí."); }
    finally { setBusy(false); }
  }

  async function togglePaid(row: TuitionRecord, method = row.paymentMethod || "cash") {
    if (row.status === "paid" && !canUndoPaid) return;
    setError("");
    try {
      await request("/api/tuition", { method: "PATCH", body: JSON.stringify({ id: row.id, status: row.status === "paid" ? "unpaid" : "paid", paymentMethod: method }) });
      setMessage(row.status === "paid" ? "Đã chuyển phiếu về chưa thu." : "Đã xác nhận thu học phí."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể cập nhật phiếu học phí."); }
  }

  async function deleteTuition(row: TuitionRecord) {
    if (!canDelete || row.status !== "unpaid" || !window.confirm(`Xóa phiếu học phí của ${row.studentName}?`)) return;
    setError("");
    try {
      await request("/api/tuition", {method:"DELETE", body:JSON.stringify({id:row.id})});
      setMessage("Đã xóa phiếu học phí chưa thu.");
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể xóa phiếu học phí."); }
  }

  function printInvoice(row: TuitionRecord, existingPopup?: Window | null) {
    const popup = existingPopup ?? window.open("", "_blank", "width=820,height=900");
    if (!popup) { setError("Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up rồi thử lại."); return; }
    const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string,string>)[char]!);
    const issuedAt = row.paidAt ? new Date(row.paidAt).toLocaleString("vi-VN") : new Date(row.createdAt).toLocaleString("vi-VN");
    const totalPaid = Number(row.paidAmount ?? (row.status === "paid" ? row.finalAmount : 0));
    const remaining = Math.max(0, Number(row.finalAmount) - totalPaid);
    const paymentStatus = remaining === 0 ? "ĐÃ THU ĐỦ" : totalPaid > 0 ? "THU MỘT PHẦN" : "CHƯA THU";
    const creatorName = userName.trim();
    const isDraft = remaining > 0;
    popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu thu PT-${String(row.id).padStart(6,"0")}</title><style>*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#30232a;margin:32px auto;max-width:760px;line-height:1.45;position:relative}.watermark{display:${isDraft ? "block" : "none"};position:fixed;z-index:0;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-35deg);font-size:112px;font-weight:bold;letter-spacing:12px;color:rgba(135,24,39,.13);pointer-events:none;white-space:nowrap}body>*:not(.watermark){position:relative;z-index:1}header{border-bottom:2px solid #871827;padding-bottom:14px}header h1{font-size:17px;letter-spacing:.4px;color:#871827;margin:0 0 4px}header p{margin:2px 0;font-size:12px}.receipt-no{position:absolute;right:0;top:0;text-align:right;font-size:11px}.receipt-no b{display:block;font-size:13px;margin-top:3px}h2{text-align:center;color:#871827;letter-spacing:1px;font-size:22px;margin:24px 0 2px}.issued{text-align:center;color:#74666c;margin:0 0 20px}.meta{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;row-gap:0}.meta div{padding:7px 0;border-bottom:1px dotted #c9bdc1}.section{color:#871827;font-weight:bold;margin:18px 0 8px}.items{width:100%;border-collapse:collapse}.items td,.items th{border:1px solid #d8cdd1;padding:9px 10px;text-align:left}.items th{background:#f8f1f3;font-size:12px}.items td:last-child,.items th:last-child{text-align:right;white-space:nowrap}.items .emphasis{font-weight:bold;background:#fcf9fa}.summary{margin-top:14px}.summary p{margin:5px 0}.status{font-weight:bold;color:#871827}.sign{display:flex;justify-content:space-between;margin-top:40px;text-align:center;min-height:110px}.sign div{width:46%;font-weight:bold;min-height:95px}.sign small{display:block;font-weight:normal;font-style:italic;color:#74666c}.creator-name{display:block;margin-top:60px;color:#30232a;font-weight:normal;font-style:normal}.print{margin:24px auto;display:block;padding:10px 18px;background:#871827;color:white;border:0;border-radius:6px}@media print{body{margin:0 auto}.print{display:none}.watermark{position:fixed}.sign{break-inside:avoid;page-break-inside:avoid}}</style></head><body><div class="watermark">DRAFT</div><header><h1>CÔNG TY TNHH TIN HỌC NGOẠI NGỮ HẠNH PHÚC</h1><p>Trung tâm Ngoại ngữ Tin học Phúc An - Bliss Center</p><p>Đ/c: 231 ấp Thới Hòa, xã Hòa Bình, tỉnh Vĩnh Long</p><p>ĐT: 0779 447 816 &nbsp; | &nbsp; MST: 1501172530</p><div class="receipt-no">Mã phiếu<b>PT-${String(row.id).padStart(6,"0")}</b></div></header><h2>PHIẾU THU HỌC PHÍ</h2><p class="issued">Ngày lập: ${escapeHtml(issuedAt)}</p><div class="meta"><div>Học viên: <b>${escapeHtml(row.studentName)}</b></div><div>Mã học viên: <b>${escapeHtml(row.studentCode)}</b></div><div>Phụ huynh: ${escapeHtml(row.parentName || "—")}</div><div>Điện thoại: ${escapeHtml(row.studentPhone || "—")}</div><div>Khóa học: <b>${escapeHtml(row.courseName)}</b></div><div>Lớp học: ${escapeHtml(row.className || "Chưa xếp lớp")}</div><div>Lịch học / thời lượng: ${escapeHtml(row.schedule || row.duration || "—")}</div><div>Hình thức đóng: ${escapeHtml(row.paymentPlan || row.paymentMethod || "Theo khóa học")}</div></div><p class="section">Chi tiết học phí</p><table class="items"><thead><tr><th>Nội dung</th><th>Số tiền</th></tr></thead><tbody><tr><td>Học phí khóa ${escapeHtml(row.courseName)}</td><td>${formatMoney(row.baseAmount)}</td></tr><tr><td>Ưu đãi học phí</td><td>− ${formatMoney(row.discountAmount)}</td></tr><tr class="emphasis"><td>Tổng học phí phải đóng sau giảm</td><td>${formatMoney(row.finalAmount)}</td></tr><tr><td>Số tiền đã đóng kỳ này (Theo tháng)</td><td>${formatMoney(totalPaid)}</td></tr><tr><td>Số tiền học phí còn lại phải thu</td><td>${formatMoney(remaining)}</td></tr></tbody></table><div class="summary"><p><b>Tổng thanh toán kỳ này: <span class="status">${formatMoney(totalPaid)}</span></b></p><p>Bằng chữ: <b>${escapeHtml(row.amountInWords || "")}</b></p><p>Còn lại phải thu: <b>${formatMoney(remaining)}</b> &nbsp;|&nbsp; Trạng thái: <span class="status">${paymentStatus}</span></p>${row.note ? `<p>Ghi chú: ${escapeHtml(row.note)}</p>` : ""}</div><div class="sign"><div>Người nộp tiền<small>(Ký và ghi rõ họ tên)</small></div><div>Người lập phiếu<small>(Ký và ghi rõ họ tên)</small><strong class="creator-name">${escapeHtml(creatorName)}</strong></div></div><button class="print" onclick="window.print()">In phiếu thu</button></body></html>`);
    popup.document.close();
  }

  return <div className="space-y-6">
    <style>{`select[aria-label^="Hình thức thanh toán"]{appearance:none;pointer-events:none;background:transparent;border:0;padding:0;box-shadow:none;color:inherit}`}</style>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f0c6cc] bg-[#fff4f4] px-4 py-3 text-sm text-[#a23848]"><span className="flex-1">{error}</span><button onClick={() => setError("")} aria-label="Đóng thông báo lỗi"><X size={16}/></button></div>}
    <div className="grid gap-3 sm:grid-cols-3">
      {summaryCards.map(({ Icon, title, amount, color, background }) => <article key={title} className="flex items-center gap-3 rounded-2xl border border-[#eee7ea] bg-white p-4 shadow-[0_6px_24px_rgba(61,25,39,.035)]"><span className={`grid size-10 place-items-center rounded-xl ${background}`}><Icon size={18} className={color}/></span><div><p className="text-[11px] text-[#8b7881]">{title}</p><p className={`mt-1 text-lg font-bold ${color}`}>{formatMoney(amount)}</p></div></article>)}
    </div>

    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Báo cáo thu tiền</h2><p className="mt-1 text-xs text-[#96848d]">Chọn khoảng ngày và bấm Xem để hiện kết quả</p></div><div className="flex flex-wrap items-end gap-2"><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Từ ngày<input type="date" value={collectionFrom} onChange={event=>{setCollectionFrom(event.target.value);setAppliedCollectionRange(null);}} className="h-9 rounded-lg border border-[#e8dfe3] bg-white px-2 text-sm"/></label><label className="grid gap-1 text-xs font-semibold text-[#6c5962]">Đến ngày<input type="date" value={collectionTo} onChange={event=>{setCollectionTo(event.target.value);setAppliedCollectionRange(null);}} className="h-9 rounded-lg border border-[#e8dfe3] bg-white px-2 text-sm"/></label><button onClick={()=>{setAppliedCollectionRange({from:collectionFrom,to:collectionTo});}} disabled={!collectionFrom||!collectionTo||collectionFrom>collectionTo} className="h-9 rounded-lg border border-[#e9dfe4] px-3 text-xs font-semibold text-[#76636d] disabled:opacity-50">Xem báo cáo</button><button onClick={exportCollectionReport} disabled={!appliedCollectionRange||!collectionRecords.length} className="h-9 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white disabled:opacity-50">Xuất CSV</button></div></div>
      {appliedCollectionRange && <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-[#f3edf0] bg-[#fcfafb] px-5 py-3 text-xs"><span>Số phiếu: <b>{collectionTotals.count}</b></span><span>Tổng cộng: <b className="text-[#871827]">{formatMoney(collectionTotals.total)}</b></span></div>}
      {appliedCollectionRange && (collectionRecords.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.06em] text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY THU</th><th className="px-4 py-3">MÃ PHIẾU</th><th className="px-4 py-3">HỌC VIÊN</th><th className="px-4 py-3">KHÓA HỌC</th><th className="px-4 py-3">HÌNH THỨC</th><th className="px-4 py-3">NGƯỜI THU</th><th className="px-5 py-3 text-right">SỐ TIỀN</th></tr></thead><tbody>{collectionRecords.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3">{new Date(`${row.paidAt!.slice(0,10)}T12:00:00`).toLocaleDateString("vi-VN")}</td><td className="px-4 py-3">PT-{String(row.id).padStart(6,"0")}</td><td className="px-4 py-3"><span className="font-medium">{row.studentName}</span><span className="block text-[10px] text-[#96848d]">{row.studentCode}</span></td><td className="px-4 py-3">{row.courseName}</td><td className="px-4 py-3">{({cash:"Tiền mặt",bank_transfer:"Chuyển khoản",card:"Thẻ",other:"Khác"} as Record<string,string>)[row.paymentMethod]||"Tiền mặt"}</td><td className="px-4 py-3">{row.paidByName||"—"}</td><td className="px-5 py-3 text-right font-semibold text-[#871827]">{formatMoney(row.finalAmount)}</td></tr>)}</tbody><tfoot className="border-t-2 border-[#eadfe4] bg-[#fcfafb]"><tr><td className="px-5 py-3 font-bold" colSpan={6}>TỔNG CỘNG · {collectionTotals.count} phiếu</td><td className="px-5 py-3 text-right font-bold text-[#871827]">{formatMoney(collectionTotals.total)}</td></tr></tfoot></table></div> : <p className="p-7 text-center text-sm text-[#887780]">Không có phiếu thu trong khoảng ngày này.</p>)}
      {appliedCollectionRange && <div className="border-t border-[#f0eaed] px-5 py-4"><h3 className="mb-3 text-sm font-bold">Tổng hợp theo hình thức thanh toán</h3><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><thead className="text-left text-[10px] font-bold text-[#9b8790]"><tr><th className="py-2">HÌNH THỨC</th><th className="py-2 text-center">SỐ PHIẾU</th><th className="py-2 text-right">TỔNG TIỀN</th></tr></thead><tbody>{([['cash','Tiền mặt'],['bank_transfer','Chuyển khoản'],['card','Thẻ'],['other','Khác']] as const).map(([key,label])=>{const count=collectionRecords.filter(row=>(row.paymentMethod||'cash')===key).length;return <tr key={key} className="border-t border-[#f3edf0]"><td className="py-2">{label}</td><td className="py-2 text-center">{count}</td><td className="py-2 text-right font-semibold">{formatMoney(collectionTotals.byMethod[key])}</td></tr>})}</tbody></table></div></div>}
    </section>

    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Phiếu học phí</h2><p className="mt-1 text-xs text-[#96848d]">{filteredRecords.length}/{records.length}  phiếu</p></div><div className="flex flex-wrap gap-2"><label className="relative block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a68e98]"/><input value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="Tìm học viên, mã, số điện thoại" className="h-9 w-64 rounded-lg border border-[#eadfe4] bg-white pl-9 pr-3 text-xs outline-none focus:border-[#c77682]" aria-label="Tìm học viên trong phiếu học phí"/></label><button onClick={() => void reload()} aria-label="Tải lại" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={14}/></button><button onClick={() => setTuitionModal(true)} disabled={!canManage||!students.some(student => student.status === "active") || !courses.some(course => course.status === "active")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white hover:bg-[#6b111e] disabled:cursor-not-allowed disabled:opacity-50"><Plus size={14}/>Tạo phiếu</button></div></div>
      <div className="flex gap-2 border-b border-[#f0eaed] px-5 py-3"><button onClick={() => setPaymentTab("unpaid")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${paymentTab === "unpaid" ? "bg-[#fff5df] text-[#9a6a13]" : "text-[#806d76] hover:bg-[#fbf7f9]"}`}>Chờ thu <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{unpaidCount}</span></button><button onClick={() => setPaymentTab("paid")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${paymentTab === "paid" ? "bg-[#eaf5ee] text-[#3b7959]" : "text-[#806d76] hover:bg-[#fbf7f9]"}`}>Đã thu <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{paidCount}</span></button></div>
      {visibleRecords.length ? <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">HỌC VIÊN</th><th className="px-4 py-3">KHÓA HỌC</th><th className="px-4 py-3 text-right">HỌC PHÍ</th><th className="px-4 py-3 text-right">GIẢM GIÁ</th><th className="px-4 py-3 text-right">PHẢI THU</th><th className="px-4 py-3">TRẠNG THÁI / HÌNH THỨC</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{visibleRecords.map(row => <tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><span className="block font-semibold">{row.studentName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.studentCode}  · {row.studentPhone || "Chưa có số điện thoại"}</span></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td><td className="px-4 py-3.5 text-right text-xs text-[#75646c]">{formatMoney(row.baseAmount)}</td><td className="px-4 py-3.5 text-right text-xs text-[#a35d36]">−{formatMoney(row.discountAmount)}<span className="mt-0.5 block text-[10px] text-[#a18c95]">{row.discountType === "percent" ? `${row.discountValue}%` : "Số tiền"}</span></td><td className="px-4 py-3.5 text-right font-bold text-[#871827]">{formatMoney(row.finalAmount)}</td><td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${row.status === "paid" ? "bg-[#eaf5ee] text-[#3b7959]" : "bg-[#fff5df] text-[#9a6a13]"}`}>{row.status === "paid" ? "Đã thu" : "Chưa thu"}</span>{row.status === "paid" ? <span className="mt-1 block text-[10px] text-[#75646c]">{({cash:"Tiền mặt",bank_transfer:"Chuyển khoản",card:"Thẻ",other:"Khác"} as Record<string,string>)[row.paymentMethod]||"Tiền mặt"}</span> : <select aria-label={`Hình thức thanh toán ${row.studentName}`} value={paymentMethods[row.id]||row.paymentMethod||"cash"} onChange={event=>setPaymentMethods(current=>({...current,[row.id]:event.target.value}))} className="mt-1 block rounded-md border border-[#e8dfe3] bg-white px-2 py-1 text-[10px]"><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select>}</td><td className="px-4 py-3.5 text-right"><div className="flex justify-end gap-1"><button onClick={() => printInvoice(row)} title="In hoá đơn" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#53657c] hover:bg-[#f3f5f8]"><Printer size={13}/>In hoá đơn</button>{row.status === "unpaid" ? <><button disabled={!canManage} onClick={() => setEditingRecord(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#77656d] hover:bg-[#f7f1f3]">Sửa</button><button disabled={!canManage} onClick={() => void togglePaid(row,paymentMethods[row.id]||row.paymentMethod||"cash")} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Xác nhận thu</button>{canDelete&&<button onClick={()=>void deleteTuition(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#a23848] hover:bg-[#fff4f4]">Xóa</button>}</> : canUndoPaid ? <button onClick={() => void togglePaid(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Hoàn tác</button> : <span className="px-2.5 py-1.5 text-xs text-[#9a8790]">Đã khóa</span>}</div></td></tr>)}</tbody></table></div> : <div className="grid min-h-40 place-items-center p-6 text-center text-sm text-[#887780]"><div><ReceiptText size={22} className="mx-auto mb-2 text-[#a64c59]"/>{loading ? "Đang tải phiếu học phí…" : studentSearch.trim() ? `Không tìm thấy phiếu trong mục ${paymentTab === "paid" ? "Đã thu" : "Chờ thu"}.` : paymentTab === "paid" ? "Chưa có phiếu đã thu." : "Chưa có phiếu chờ thu. Tạo phiếu để ghi nhận học phí và khoản giảm giá."}</div></div>}
    </section>

    {canManage&&(tuitionModal || editingRecord) && <TuitionModal record={editingRecord ?? undefined} courses={courses.filter(course => course.status === "active")} students={students.filter(student => student.status === "active")} classes={classes.filter(item=>item.status==="active")} busy={busy} onClose={() => {setTuitionModal(false);setEditingRecord(null);}} onSubmit={saveTuition}/>}
    {message && <div role="status" className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-2 rounded-xl bg-[#2d5444] px-4 py-3 text-sm font-medium text-white shadow-xl"><span className="grid size-6 place-items-center rounded-full bg-white/15"><Check size={14}/></span>{message}</div>}
  </div>;
}

export function CourseModal({ course, busy, onClose, onSubmit }: { course: Course | null; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="course-modal-title" className="my-4 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Danh mục khóa học</p><h2 id="course-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">{course ? "Cập nhật khóa học" : "Thêm khóa học"}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div><form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6"><label className={label}>Tên khóa học *<input name="name" required defaultValue={course?.name ?? ""} className={input} placeholder="Tiếng Anh giao tiếp"/></label><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Nhóm khóa học<select name="category" defaultValue={course?.category ?? "Tiếng Anh"} className={input}>{course?.category && !["Tiếng Anh", "Tiếng Trung", "Tin học"].includes(course.category) && <option value={course.category}>{course.category}</option>}<option value="Tiếng Anh">Tiếng Anh</option><option value="Tiếng Trung">Tiếng Trung</option><option value="Tin học">Tin học</option></select></label><label className={label}>Cách tính học phí<select name="billingUnit" defaultValue={course?.billingUnit??"month"} className={input}><option value="month">Theo tháng</option><option value="session">Theo buổi</option></select></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Thời lượng (tháng)<input name="durationMonths" type="number" min="1" step="1" required defaultValue={course?.durationMonths ?? 3} className={input}/></label><label className={label}>Số buổi toàn khóa<input name="lessonCount" type="number" min="0" step="1" defaultValue={course?.lessonCount??0} className={input}/></label></div><label className={label}>Học phí (₫) *<input name="tuition" type="number" min="0" step="1000" required defaultValue={course?.tuition ?? 0} className={input}/></label><div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Hủy</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy ? "Đang lưu…" : "Lưu khóa học"}</button></div></form></section></div>;
}

export function TuitionModal({ courses, students, classes=[], busy, onClose, onSubmit, admissionId, initialStudentId, initialCourseId, record }: { courses: Course[]; students: Student[]; classes?:CenterClass[]; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; admissionId?: number; initialStudentId?: number; initialCourseId?: number; record?:TuitionRecord }) {
  const [courseId, setCourseId] = useState(String(record?.courseId ?? initialCourseId ?? courses[0]?.id ?? ""));
  const [discountType, setDiscountType] = useState<"fixed" | "percent">(record?.discountType ?? "fixed");
  const [discountValue, setDiscountValue] = useState(String(record?.discountValue ?? 0));
  const course = courses.find(item => item.id === Number(courseId));
  const discountInput = Math.max(0, Number(discountValue) || 0);
  const discountAmount = Math.min(course?.tuition ?? 0, discountType === "percent" ? Math.round((course?.tuition ?? 0) * discountInput / 100) : Math.round(discountInput));
  const finalAmount = Math.max(0, (course?.tuition ?? 0) - discountAmount);

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="tuition-modal-title" className="my-4 w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Thu học phí</p><h2 id="tuition-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">{record ? "Sửa phiếu học phí" : "Tạo phiếu học phí"}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div>
      <form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">{admissionId && <input type="hidden" name="admissionId" value={admissionId}/>}<label className={label}>Học viên *<select name="studentId" required defaultValue={String(record?.studentId ?? initialStudentId ?? "")} disabled={!!record} className={input}><option value="" disabled>Chọn học viên</option>{students.map(student => <option key={student.id} value={student.id}>{student.code}  · {student.fullName}</option>)}</select></label><label className={label}>Khóa học *<select name="courseId" required value={courseId} onChange={event => setCourseId(event.target.value)} disabled={!!record} className={input}><option value="" disabled>Chọn khóa học</option>{courses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{record && <><input type="hidden" name="studentId" value={record.studentId}/><input type="hidden" name="courseId" value={record.courseId}/></>}<label className={label}>Gắn với lớp học<select name="classId" defaultValue={String(record?.classId ?? "")} className={input}><option value="">Chưa xếp lớp</option>{classes.filter(x=>x.courseName===course?.name).map(x=><option key={x.id} value={x.id}>{x.code}  · {x.name}</option>)}</select><span className="font-normal text-[#96848d]">Sau khi thu tiền, quản lý chỉ cần duyệt để xếp học viên vào lớp này.</span></label><label className={label}>Hình thức thanh toán<select name="paymentMethod" defaultValue={record?.paymentMethod || "cash"} className={input}><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select></label><div className="flex items-center justify-between rounded-xl bg-[#faf6f8] px-4 py-3"><span className="flex items-center gap-2 text-xs font-medium text-[#806d76]"><BookOpen size={15}/>Học phí khóa học</span><strong className="text-sm text-[#3d3036]">{formatMoney(course?.tuition ?? 0)}</strong></div><div className="grid gap-3 sm:grid-cols-[1fr_1.2fr]"><label className={label}>Loại giảm giá<select name="discountType" value={discountType} onChange={event => setDiscountType(event.target.value as "fixed" | "percent")} className={input}><option value="fixed">Số tiền (₫)</option><option value="percent">Phần trăm (%)</option></select></label><label className={label}>{discountType === "percent" ? "Mức giảm (%)" : "Số tiền giảm (₫)"}<input name="discountValue" type="number" min="0" max={discountType === "percent" ? 100 : course?.tuition ?? 0} step="1" value={discountValue} onChange={event => setDiscountValue(event.target.value)} className={input}/></label></div><div className="space-y-2 rounded-xl border border-[#eee7ea] p-4"><div className="flex justify-between text-xs text-[#806d76]"><span>Giảm giá</span><span>−{formatMoney(discountAmount)}</span></div><div className="flex justify-between border-t border-dashed border-[#e9dfe4] pt-3"><span className="text-sm font-semibold text-[#3d3036]">Cần thu</span><strong className="text-lg text-[#871827]">{formatMoney(finalAmount)}</strong></div></div><label className={label}>Ghi chú<textarea name="note" rows={2} defaultValue={record?.note ?? ""} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm outline-none focus:border-[#c77682]" placeholder="Ví dụ: ưu đãi đăng ký sớm"/></label>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Hủy</button><button disabled={busy || !students.length || !course || discountInput > (discountType === "percent" ? 100 : course?.tuition ?? 0)} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy ? "Đang lưu…" : record ? "Lưu thay đổi" : "Tạo phiếu"}</button>{!record && <><button type="submit" data-intent="print" disabled={busy || !students.length || !course} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d] disabled:opacity-60">In hóa đơn</button><button type="submit" data-intent="confirm" disabled={busy || !students.length || !course || discountInput > (discountType === "percent" ? 100 : course?.tuition ?? 0)} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">Xác nhận thu</button></>}</div>
      </form>
    </section>
  </div>;
}
