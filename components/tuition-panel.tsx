"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, Calendar, Check, CircleDollarSign, Clock3, Pencil, Plus, Printer, ReceiptText, RefreshCw, Search, X } from "lucide-react";
import { usePagedList } from "@/components/list-pager";

export type Course = { id: number; name: string; category: string; durationMonths: number; billingUnit:"month"|"session"; lessonCount:number; tuition: number; status: string; entranceExamId?: number | null };
export type EntranceExamOption = { id: number; title: string; code: string };
export type Student = { id: number; code: string; fullName: string; phone: string; status: string };
type CenterClass = {id:number;code:string;name:string;courseName:string;status:string};
type TuitionPayment = { id:number; amount:number; paymentMethod:string; paidBy:string; paidByName:string; note:string; paidAt:string };
type TuitionRecord = { id: number; studentId: number; studentCode: string; studentName: string; studentPhone: string; courseId: number; courseName: string; classId:number|null; className:string|null; baseAmount: number; discountType: "fixed" | "percent"; discountValue: number; discountAmount: number; finalAmount: number; collectionType?: "course" | "month" | "percent" | "custom"; collectionValue?: number; status: "paid" | "unpaid"; paymentMethod: string; paidByName?:string|null; paidAmount?: number|null; payments?:TuitionPayment[]; parentName?: string|null; schedule?: string|null; duration?: string|null; paymentPlan?: string|null; amountInWords?: string|null; note: string; paidAt: string | null; createdAt: string };

const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
const label = "grid gap-1.5 text-xs font-semibold text-[#6c5962]";
const formatMoney = (amount: number) => `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;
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
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
};
const localTodayIso = () => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

function CollectionDateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="grid gap-1 text-xs font-semibold text-[#6c5962]">
      {label}
      <span className="relative block">
        <input
          inputMode="numeric"
          autoComplete="off"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={value}
          onChange={e => onChange(maskDate(e.target.value))}
          className="h-9 w-full min-w-[9rem] rounded-lg border border-[#e8dfe3] bg-white px-2 pr-8 text-sm outline-none focus:border-[#c77682]"
        />
        <input
          type="date"
          tabIndex={-1}
          value={toIsoDate(value)}
          onChange={e => {
            const [year, month, day] = e.target.value.split("-");
            if (year && month && day) onChange(`${day}/${month}/${year}`);
          }}
          className="absolute right-0 top-0 h-9 w-9 opacity-0"
          aria-label={`Chọn ${label.toLowerCase()}`}
        />
        <Calendar size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[#806d76]" />
      </span>
    </label>
  );
}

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
  const [paymentRecord, setPaymentRecord] = useState<TuitionRecord|null>(null);
  const [collectionFrom, setCollectionFrom] = useState(() => isoToDmY(`${localTodayIso().slice(0, 7)}-01`));
  const [collectionTo, setCollectionTo] = useState(() => isoToDmY(localTodayIso()));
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
  const invoicePage = usePagedList(visibleRecords, `${studentSearch}|${paymentTab}`);
  const unpaidCount = records.filter(row => row.status === "unpaid").length;
  const paidCount = records.filter(row => row.status === "paid").length;
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3200);
    return () => clearTimeout(timer);
  }, [message]);

  const totals = useMemo(() => records.reduce((sum, row) => {
    sum.charged += Number(row.finalAmount) || 0;
    const paidAmount=Number(row.paidAmount??(row.status==="paid"?row.finalAmount:0))||0;
    sum.paid += paidAmount;
    sum.unpaid += Math.max(0,(Number(row.finalAmount)||0)-paidAmount);
    return sum;
  }, { charged: 0, paid: 0, unpaid: 0 }), [records]);
  const summaryCards = [
    { Icon: CircleDollarSign, title: "Tổng học phí (mọi phiếu)", amount: totals.charged, color: "text-[#871827]", background: "bg-[#f8e8eb]" },
    { Icon: Check, title: "Đã thu (mọi phiếu)", amount: totals.paid, color: "text-[#347958]", background: "bg-[#eaf5ee]" },
    { Icon: Clock3, title: "Chưa thu (mọi phiếu)", amount: totals.unpaid, color: "text-[#a57118]", background: "bg-[#fff5df]" },
  ];
  const collectionRecords = appliedCollectionRange ? records.flatMap(row=>{
    const history=row.payments?.length?row.payments:row.status==="paid"&&row.paidAt?[{id:0,amount:row.finalAmount,paymentMethod:row.paymentMethod,paidByName:row.paidByName,paidAt:row.paidAt}]:[];
    return history.filter(payment=>payment.paidAt.slice(0,10)>=appliedCollectionRange.from&&payment.paidAt.slice(0,10)<=appliedCollectionRange.to).map(payment=>({...row,paymentId:payment.id,finalAmount:Number(payment.amount),paidAt:payment.paidAt,paymentMethod:payment.paymentMethod,paidByName:payment.paidByName}));
  }).sort((a,b)=>(b.paidAt||"").localeCompare(a.paidAt||"")) : [];
  const collectionTotals = collectionRecords.reduce((sum,row)=>{sum.total+=Number(row.finalAmount)||0;sum.count++;const method=(['cash','bank_transfer','card','other'].includes(row.paymentMethod)?row.paymentMethod:'cash') as keyof typeof sum.byMethod;sum.byMethod[method]+=Number(row.finalAmount)||0;return sum;},{total:0,count:0,byMethod:{cash:0,bank_transfer:0,card:0,other:0}});

  function applyCollectionReport() {
    if (!collectionFrom.trim() || !collectionTo.trim()) {
      setError("Nhập đủ từ ngày và đến ngày cho báo cáo thu tiền.");
      return;
    }
    const fromIso = toIsoDate(collectionFrom);
    const toIso = toIsoDate(collectionTo);
    if (!fromIso || !toIso) {
      setError("Ngày thu phải theo định dạng dd/mm/yyyy và là ngày hợp lệ.");
      return;
    }
    if (fromIso > toIso) {
      setError("Từ ngày không được sau đến ngày.");
      return;
    }
    setError("");
    setAppliedCollectionRange({ from: fromIso, to: toIso });
  }

  function exportCollectionReport() {
    const csvCell=(value:unknown)=>`"${String(value??"").replace(/"/g,'""')}"`;
    const labels:Record<string,string>={cash:"Tiền mặt",bank_transfer:"Chuyển khoản",card:"Thẻ",other:"Khác"};
    const lines=[["Ngày thu","Mã phiếu","Học viên","Mã học viên","Khóa học","Hình thức thanh toán","Số tiền","Người thu"],...collectionRecords.map(row=>[row.paidAt?.slice(0,10),`PT-${String(row.id).padStart(6,"0")}${row.paymentId?`-T${String(row.paymentId).padStart(4,"0")}`:""}`,row.studentName,row.studentCode,row.courseName,labels[row.paymentMethod]||"Tiền mặt",row.finalAmount,row.paidByName||""]),[],["TỔNG CỘNG","Số phiếu",collectionTotals.count,"Tổng tiền",collectionTotals.total],...[...["cash","bank_transfer","card","other"] as const].map(method=>[labels[method],collectionTotals.byMethod[method]])].map(line=>line.map(csvCell).join(","));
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
        const created = await request<{id:number;finalAmount:number}>("/api/tuition", { method: "POST", body: JSON.stringify({ ...data, studentId: Number(data.studentId), courseId: Number(data.courseId), admissionId: data.admissionId ? Number(data.admissionId) : undefined, discountValue: Number(data.discountValue || 0) }) });
        if (intent === "confirm") await request("/api/tuition", { method: "PATCH", body: JSON.stringify({id:created.id,action:"payment",amount:created.finalAmount,paymentMethod:data.paymentMethod}) });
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
    if(row.status==="unpaid"){setPaymentMethods(current=>({...current,[row.id]:method}));setPaymentRecord(row);return;}
    if (row.status === "paid" && !canUndoPaid) return;
    setError("");
    try {
      await request("/api/tuition", { method: "PATCH", body: JSON.stringify({ id: row.id, status: row.status === "paid" ? "unpaid" : "paid", paymentMethod: method }) });
      setMessage(row.status === "paid" ? "Đã chuyển phiếu về chưa thu." : "Đã xác nhận thu học phí."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể cập nhật phiếu học phí."); }
  }

  async function savePayment(amount:number,method:string){
    if(!paymentRecord)return;
    setBusy(true);setError("");
    try{
      const result=await request<{fullyPaid:boolean;paidAmount:number;remaining:number}>("/api/tuition",{method:"PATCH",body:JSON.stringify({id:paymentRecord.id,action:"payment",amount,paymentMethod:method})});
      const receipt={...paymentRecord,paidAmount:result.paidAmount,paidAt:new Date().toISOString(),paymentMethod:method};
      setPaymentRecord(null);setMessage(result.fullyPaid?"Đã thu đủ học phí hóa đơn.":"Đã ghi nhận lần thu; hóa đơn còn số dư.");await reload();printInvoice(receipt,null,amount);
    }catch(err){setError(err instanceof Error?err.message:"Không thể ghi nhận lần thu.");}
    finally{setBusy(false);}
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

  function printInvoice(row: TuitionRecord, existingPopup?: Window | null, currentPaymentAmount?: number) {
    const popup = existingPopup ?? window.open("", "_blank", "width=820,height=900");
    if (!popup) { setError("Trình duyệt đang chặn cửa sổ in. Hãy cho phép pop-up rồi thử lại."); return; }
    const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string,string>)[char]!);
    const issuedAt = row.paidAt ? new Date(row.paidAt).toLocaleString("vi-VN") : new Date(row.createdAt).toLocaleString("vi-VN");
    const totalPaid = Number(row.paidAmount ?? (row.status === "paid" ? row.finalAmount : 0));
    const paidThisTime = currentPaymentAmount ?? totalPaid;
    const paymentMethodLabel = ({cash:"Tiền mặt",bank_transfer:"Chuyển khoản",card:"Thẻ",other:"Khác"} as Record<string,string>)[row.paymentMethod] || "Tiền mặt";
    const remaining = Math.max(0, Number(row.finalAmount) - totalPaid);
    const paymentStatus = remaining === 0 ? "ĐÃ THU ĐỦ" : totalPaid > 0 ? "THU MỘT PHẦN" : "CHƯA THU";
    const creatorName = userName.trim();
    const isDraft = currentPaymentAmount === undefined && totalPaid === 0 && remaining > 0;
    popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu thu PT-${String(row.id).padStart(6,"0")}</title><style>*{box-sizing:border-box}body{font:14px Arial,sans-serif;color:#30232a;margin:32px auto;max-width:760px;line-height:1.45;position:relative}.watermark{display:${isDraft ? "block" : "none"};position:fixed;z-index:0;left:50%;top:50%;transform:translate(-50%,-50%) rotate(-35deg);font-size:112px;font-weight:bold;letter-spacing:12px;color:rgba(135,24,39,.13);pointer-events:none;white-space:nowrap}body>*:not(.watermark){position:relative;z-index:1}header{border-bottom:2px solid #871827;padding-bottom:14px}header h1{font-size:17px;letter-spacing:.4px;color:#871827;margin:0 0 4px}header p{margin:2px 0;font-size:12px}.receipt-no{position:absolute;right:0;top:0;text-align:right;font-size:11px}.receipt-no b{display:block;font-size:13px;margin-top:3px}h2{text-align:center;color:#871827;letter-spacing:1px;font-size:22px;margin:24px 0 2px}.issued{text-align:center;color:#74666c;margin:0 0 20px}.meta{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;row-gap:0}.meta div{padding:7px 0;border-bottom:1px dotted #c9bdc1}.section{color:#871827;font-weight:bold;margin:18px 0 8px}.items{width:100%;border-collapse:collapse}.items td,.items th{border:1px solid #d8cdd1;padding:9px 10px;text-align:left}.items th{background:#f8f1f3;font-size:12px}.items td:last-child,.items th:last-child{text-align:right;white-space:nowrap}.items .emphasis{font-weight:bold;background:#fcf9fa}.summary{margin-top:14px}.summary p{margin:5px 0}.status{font-weight:bold;color:#871827}.sign{display:flex;justify-content:space-between;margin-top:40px;text-align:center;min-height:110px}.sign div{width:46%;font-weight:bold;min-height:95px}.sign small{display:block;font-weight:normal;font-style:italic;color:#74666c}.creator-name{display:block;margin-top:60px;color:#30232a;font-weight:normal;font-style:normal}.print{margin:24px auto;display:block;padding:10px 18px;background:#871827;color:white;border:0;border-radius:6px}@media print{body{margin:0 auto}.print{display:none}.watermark{position:fixed}.sign{break-inside:avoid;page-break-inside:avoid}}</style></head><body><div class="watermark">DRAFT</div><header><h1>CÔNG TY TNHH TIN HỌC NGOẠI NGỮ HẠNH PHÚC</h1><p>Trung tâm Ngoại ngữ Tin học Phúc An - Bliss Center</p><p>Đ/c: 231 ấp Thới Hòa, xã Hòa Bình, tỉnh Vĩnh Long</p><p>ĐT: 0779 447 816 &nbsp; | &nbsp; MST: 1501172530</p><div class="receipt-no">Mã phiếu<b>PT-${String(row.id).padStart(6,"0")}</b></div></header><h2>PHIẾU THU HỌC PHÍ</h2><p class="issued">Ngày lập: ${escapeHtml(issuedAt)}</p><div class="meta"><div>Học viên: <b>${escapeHtml(row.studentName)}</b></div><div>Mã học viên: <b>${escapeHtml(row.studentCode)}</b></div><div>Phụ huynh: ${escapeHtml(row.parentName || "—")}</div><div>Điện thoại: ${escapeHtml(row.studentPhone || "—")}</div><div>Khóa học: <b>${escapeHtml(row.courseName)}</b></div><div>Lớp học: ${escapeHtml(row.className || "Chưa xếp lớp")}</div><div>Lịch học / thời lượng: ${escapeHtml(row.schedule || row.duration || "—")}</div><div>Hình thức đóng: ${escapeHtml(row.paymentPlan || paymentMethodLabel)}</div></div><p class="section">Chi tiết học phí</p><table class="items"><thead><tr><th>Nội dung</th><th>Số tiền</th></tr></thead><tbody><tr><td>Học phí khóa ${escapeHtml(row.courseName)}</td><td>${formatMoney(row.baseAmount)}</td></tr><tr><td>Ưu đãi học phí</td><td>− ${formatMoney(row.discountAmount)}</td></tr><tr class="emphasis"><td>Tổng học phí phải đóng sau giảm</td><td>${formatMoney(row.finalAmount)}</td></tr><tr><td>Số tiền đã đóng kỳ này (Theo tháng)</td><td>${formatMoney(paidThisTime)}</td></tr><tr><td>Số tiền học phí còn lại phải thu</td><td>${formatMoney(remaining)}</td></tr></tbody></table><div class="summary"><p><b>Tổng thanh toán kỳ này: <span class="status">${formatMoney(paidThisTime)}</span></b></p><p>Bằng chữ: <b>${escapeHtml(row.amountInWords || "")}</b></p><p>Còn lại phải thu: <b>${formatMoney(remaining)}</b></p>${row.note ? `<p>Ghi chú: ${escapeHtml(row.note)}</p>` : ""}</div><div class="sign"><div>Người nộp tiền<small>(Ký và ghi rõ họ tên)</small></div><div>Người lập phiếu<small>(Ký và ghi rõ họ tên)</small><strong class="creator-name">${escapeHtml(creatorName)}</strong></div></div><button class="print" onclick="window.print()">In phiếu thu</button></body></html>`);
    popup.document.close();
  }

  return <div className="space-y-6">
    <style>{`select[aria-label^="Hình thức thanh toán"]{appearance:none;pointer-events:none;background:transparent;border:0;padding:0;box-shadow:none;color:inherit}`}</style>
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f0c6cc] bg-[#fff4f4] px-4 py-3 text-sm text-[#a23848]"><span className="flex-1">{error}</span><button onClick={() => setError("")} aria-label="Đóng thông báo lỗi"><X size={16}/></button></div>}
    <div className="grid gap-3 sm:grid-cols-3">
      {summaryCards.map(({ Icon, title, amount, color, background }) => <article key={title} className="flex items-center gap-3 rounded-2xl border border-[#eee7ea] bg-white p-4 shadow-[0_6px_24px_rgba(61,25,39,.035)]"><span className={`grid size-10 place-items-center rounded-xl ${background}`}><Icon size={18} className={color}/></span><div><p className="text-[11px] text-[#8b7881]">{title}</p><p className={`mt-1 text-lg font-bold ${color}`}>{formatMoney(amount)}</p></div></article>)}
    </div>

    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#f0eaed] px-5 py-4">
        <div>
          <h2 className="font-bold">Báo cáo thu tiền</h2>
          <p className="mt-1 max-w-xl text-xs text-[#96848d]">
            Lọc theo <strong>ngày thu tiền</strong> (dd/mm/yyyy) · <strong>Tổng cộng</strong> = mọi lần thu trong kỳ (mọi phiếu).
            Ba ô thẻ phía trên là <strong>toàn hệ thống</strong>, không theo ngày.
            So với <strong>Báo cáo tiếp nhận</strong>: dùng cùng khoảng ngày; ô «Đã thu trong kỳ» ở tiếp nhận ≤ «Tổng cộng» ở đây (vì đây gồm cả thu không qua hồ sơ trong danh sách tiếp nhận).
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <CollectionDateField label="Từ ngày (ngày thu)" value={collectionFrom} onChange={v => { setCollectionFrom(v); setAppliedCollectionRange(null); }} />
          <CollectionDateField label="Đến ngày" value={collectionTo} onChange={v => { setCollectionTo(v); setAppliedCollectionRange(null); }} />
          <button type="button" onClick={applyCollectionReport} className="h-9 rounded-lg border border-[#e9dfe4] px-3 text-xs font-semibold text-[#76636d]">Xem báo cáo</button>
          <button type="button" onClick={exportCollectionReport} disabled={!appliedCollectionRange || !collectionRecords.length} className="h-9 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white disabled:opacity-50">Xuất CSV</button>
        </div>
      </div>
      {appliedCollectionRange && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-[#f3edf0] bg-[#fcfafb] px-5 py-3 text-xs">
          <span>Kỳ (ngày thu): <b>{isoToDmY(appliedCollectionRange.from)} – {isoToDmY(appliedCollectionRange.to)}</b></span>
          <span>Số lần thu: <b>{collectionTotals.count}</b></span>
          <span>Tổng cộng: <b className="text-[#871827]">{formatMoney(collectionTotals.total)}</b></span>
        </div>
      )}
      {appliedCollectionRange && (collectionRecords.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.06em] text-[#9b8790]"><tr><th className="px-5 py-3">NGÀY THU</th><th className="px-4 py-3">MÃ PHIẾU</th><th className="px-4 py-3">HỌC VIÊN</th><th className="px-4 py-3">KHÓA HỌC</th><th className="px-4 py-3">HÌNH THỨC</th><th className="px-4 py-3">NGƯỜI THU</th><th className="px-5 py-3 text-right">SỐ TIỀN</th></tr></thead><tbody>{collectionRecords.map(row=><tr key={`${row.id}-${row.paymentId??0}`} className="border-t border-[#f3edf0]"><td className="px-5 py-3">{new Date(`${row.paidAt!.slice(0,10)}T12:00:00`).toLocaleDateString("vi-VN")}</td><td className="px-4 py-3">PT-{String(row.id).padStart(6,"0")}{row.paymentId?`-T${String(row.paymentId).padStart(4,"0")}`:""}</td><td className="px-4 py-3"><span className="font-medium">{row.studentName}</span><span className="block text-[10px] text-[#96848d]">{row.studentCode}</span></td><td className="px-4 py-3">{row.courseName}</td><td className="px-4 py-3">{({cash:"Tiền mặt",bank_transfer:"Chuyển khoản",card:"Thẻ",other:"Khác"} as Record<string,string>)[row.paymentMethod]||"Tiền mặt"}</td><td className="px-4 py-3">{row.paidByName||"—"}</td><td className="px-5 py-3 text-right font-semibold text-[#871827]">{formatMoney(row.finalAmount)}</td></tr>)}</tbody><tfoot className="border-t-2 border-[#eadfe4] bg-[#fcfafb]"><tr><td className="px-5 py-3 font-bold" colSpan={6}>TỔNG CỘNG · {collectionTotals.count} phiếu</td><td className="px-5 py-3 text-right font-bold text-[#871827]">{formatMoney(collectionTotals.total)}</td></tr></tfoot></table></div> : <p className="p-7 text-center text-sm text-[#887780]">Không có phiếu thu trong khoảng ngày này.</p>)}
      {appliedCollectionRange && <div className="border-t border-[#f0eaed] px-5 py-4"><h3 className="mb-3 text-sm font-bold">Tổng hợp theo hình thức thanh toán</h3><div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm"><thead className="text-left text-[10px] font-bold text-[#9b8790]"><tr><th className="py-2">HÌNH THỨC</th><th className="py-2 text-center">SỐ PHIẾU</th><th className="py-2 text-right">TỔNG TIỀN</th></tr></thead><tbody>{([['cash','Tiền mặt'],['bank_transfer','Chuyển khoản'],['card','Thẻ'],['other','Khác']] as const).map(([key,label])=>{const count=collectionRecords.filter(row=>(row.paymentMethod||'cash')===key).length;return <tr key={key} className="border-t border-[#f3edf0]"><td className="py-2">{label}</td><td className="py-2 text-center">{count}</td><td className="py-2 text-right font-semibold">{formatMoney(collectionTotals.byMethod[key])}</td></tr>})}</tbody></table></div></div>}
    </section>

    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Phiếu học phí</h2><p className="mt-1 text-xs text-[#96848d]">{filteredRecords.length}/{records.length}  phiếu</p></div><div className="flex flex-wrap gap-2"><label className="relative block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a68e98]"/><input value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="Tìm học viên, mã, số điện thoại" className="h-9 w-64 rounded-lg border border-[#eadfe4] bg-white pl-9 pr-3 text-xs outline-none focus:border-[#c77682]" aria-label="Tìm học viên trong phiếu học phí"/></label><button onClick={() => void reload()} aria-label="Tải lại" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={14}/></button><button onClick={() => setTuitionModal(true)} disabled={!canManage||!students.some(student => student.status === "active") || !courses.some(course => course.status === "active")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white hover:bg-[#6b111e] disabled:cursor-not-allowed disabled:opacity-50"><Plus size={14}/>Tạo phiếu</button></div></div>
      <div className="flex gap-2 border-b border-[#f0eaed] px-5 py-3"><button onClick={() => setPaymentTab("unpaid")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${paymentTab === "unpaid" ? "bg-[#fff5df] text-[#9a6a13]" : "text-[#806d76] hover:bg-[#fbf7f9]"}`}>Chờ thu <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{unpaidCount}</span></button><button onClick={() => setPaymentTab("paid")} className={`rounded-lg px-3 py-2 text-xs font-semibold ${paymentTab === "paid" ? "bg-[#eaf5ee] text-[#3b7959]" : "text-[#806d76] hover:bg-[#fbf7f9]"}`}>Đã thu <span className="ml-1 rounded-full bg-white/70 px-1.5 py-0.5">{paidCount}</span></button></div>
      {visibleRecords.length ? <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">HỌC VIÊN</th><th className="px-4 py-3">KHÓA HỌC</th><th className="px-4 py-3 text-right">HỌC PHÍ</th><th className="px-4 py-3 text-right">H&#204;NH TH&#7912;C THU / GI&#7842;M</th><th className="px-4 py-3 text-right">PHẢI THU</th><th className="px-4 py-3">TRẠNG THÁI / HÌNH THỨC</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{invoicePage.rows.map(row => <tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><span className="block font-semibold">{row.studentName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.studentCode}  · {row.studentPhone || "Chưa có số điện thoại"}</span></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td><td className="px-4 py-3.5 text-right text-xs text-[#75646c]">{formatMoney(row.baseAmount)}</td><td className="px-4 py-3.5 text-right text-xs text-[#a35d36]">{row.collectionType&&row.collectionType!=="course"?<span className="text-[#75646c]">{row.collectionType==="month"?<>Theo th&#225;ng</>:row.collectionType==="percent"?<>{row.collectionValue}% h&#7885;c ph&#237;</>:<>S&#7889; ti&#7873;n t&#7921; nh&#7853;p</>}</span>:<>{"-"}{formatMoney(row.discountAmount)}<span className="mt-0.5 block text-[10px] text-[#a18c95]">{row.discountType==="percent"?`${row.discountValue}%`:"S&#7889; ti&#7873;n"}</span></>}</td><td className="px-4 py-3.5 text-right font-bold text-[#871827]">{formatMoney(row.finalAmount)}</td><td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${row.status==="paid"?"bg-[#eaf5ee] text-[#3b7959]":"bg-[#fff5df] text-[#9a6a13]"}`}>{row.status==="paid"?<>&#272;&#227; thu &#273;&#7911;</>:Number(row.paidAmount??0)>0?<>Thu m&#7897;t ph&#7847;n</>:<>Ch&#432;a thu</>}</span><span className="mt-1 block text-[10px] text-[#75646c]">{row.status==="unpaid"&&Number(row.paidAmount??0)>0&&<>&#272;&#227; thu {formatMoney(Number(row.paidAmount) )} &#183; C&#242;n {formatMoney(Math.max(0,Number(row.finalAmount)-Number(row.paidAmount)))}</>}</span>{row.status === "paid" ? <span className="mt-1 block text-[10px] text-[#75646c]">{({cash:"Tiền mặt",bank_transfer:"Chuyển khoản",card:"Thẻ",other:"Khác"} as Record<string,string>)[row.paymentMethod]||"Tiền mặt"}</span> : <select aria-label={`Hình thức thanh toán ${row.studentName}`} value={paymentMethods[row.id]||row.paymentMethod||"cash"} onChange={event=>setPaymentMethods(current=>({...current,[row.id]:event.target.value}))} className="mt-1 block rounded-md border border-[#e8dfe3] bg-white px-2 py-1 text-[10px]"><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select>}</td><td className="px-4 py-3.5 text-right"><div className="flex justify-end gap-1"><button onClick={()=>printInvoice(row)} title="Print invoice" className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#53657c] hover:bg-[#f3f5f8]"><Printer size={13}/>In h&#243;a &#273;&#417;n</button>{row.status==="unpaid"?<><button disabled={!canManage} onClick={()=>setEditingRecord(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#77656d] hover:bg-[#f7f1f3]">S&#7917;a</button><button disabled={!canManage} onClick={()=>void togglePaid(row,paymentMethods[row.id]||row.paymentMethod||"cash")} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Thu ti&#7873;n</button>{canDelete&&!Number(row.paidAmount??0)&&<button onClick={()=>void deleteTuition(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#a23848] hover:bg-[#fff4f4]">X&#243;a</button>}</>:canUndoPaid?<button onClick={()=>void togglePaid(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Ho&#224;n t&#225;c</button>:<span className="px-2.5 py-1.5 text-xs text-[#9a8790]">&#272;&#227; kh&#243;a</span>}</div></td></tr>)}</tbody></table></div> : <div className="grid min-h-40 place-items-center p-6 text-center text-sm text-[#887780]"><div><ReceiptText size={22} className="mx-auto mb-2 text-[#a64c59]"/>{loading ? "Đang tải phiếu học phí…" : studentSearch.trim() ? `Không tìm thấy phiếu trong mục ${paymentTab === "paid" ? "Đã thu" : "Chờ thu"}.` : paymentTab === "paid" ? "Chưa có phiếu đã thu." : "Chưa có phiếu chờ thu. Tạo phiếu để ghi nhận học phí và khoản giảm giá."}</div></div>}{invoicePage.pager}
    </section>

    {canManage&&(tuitionModal || editingRecord) && <TuitionModal record={editingRecord ?? undefined} courses={courses.filter(course => course.status === "active")} students={students.filter(student => student.status === "active")} classes={classes.filter(item=>item.status==="active")} busy={busy} onClose={() => {setTuitionModal(false);setEditingRecord(null);}} onSubmit={saveTuition}/>}
    {paymentRecord&&<PaymentModal key={paymentRecord.id} record={paymentRecord} method={paymentMethods[paymentRecord.id]||paymentRecord.paymentMethod||"cash"} busy={busy} onClose={()=>setPaymentRecord(null)} onSubmit={savePayment} onPrint={payment=>printInvoice({...paymentRecord,paidAmount:paymentRecord.paidAmount??0,paidAt:payment.paidAt,paymentMethod:payment.paymentMethod},null,payment.amount)}/>}
    {message && <div role="status" className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-2 rounded-xl bg-[#2d5444] px-4 py-3 text-sm font-medium text-white shadow-xl"><span className="grid size-6 place-items-center rounded-full bg-white/15"><Check size={14}/></span>{message}</div>}
  </div>;
}

export function CourseModal({ course, entranceExams = [], busy, onClose, onSubmit }: { course: Course | null; entranceExams?: EntranceExamOption[]; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-labelledby="course-modal-title" className="my-4 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Danh mục khóa học</p><h2 id="course-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">{course ? "Cập nhật khóa học" : "Thêm khóa học"}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div><form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6"><label className={label}>Tên khóa học *<input name="name" required defaultValue={course?.name ?? ""} className={input} placeholder="Tiếng Anh giao tiếp"/></label><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Nhóm khóa học<select name="category" defaultValue={course?.category ?? "Tiếng Anh"} className={input}>{course?.category && !["Tiếng Anh", "Tiếng Trung", "Tin học"].includes(course.category) && <option value={course.category}>{course.category}</option>}<option value="Tiếng Anh">Tiếng Anh</option><option value="Tiếng Trung">Tiếng Trung</option><option value="Tin học">Tin học</option></select></label><label className={label}>Cách tính học phí<select name="billingUnit" defaultValue={course?.billingUnit??"month"} className={input}><option value="month">Theo tháng</option><option value="session">Theo buổi</option></select></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Thời lượng (tháng)<input name="durationMonths" type="number" min="1" step="1" required defaultValue={course?.durationMonths ?? 3} className={input}/></label><label className={label}>Số buổi toàn khóa<input name="lessonCount" type="number" min="0" step="1" defaultValue={course?.lessonCount??0} className={input}/></label></div><label className={label}>Học phí (₫) *<input name="tuition" type="number" min="0" step="1000" required defaultValue={course?.tuition ?? 0} className={input}/></label><label className={label}>Đề test đầu vào<select name="entranceExamId" defaultValue={course?.entranceExamId ? String(course.entranceExamId) : ""} className={input}><option value="">— Chưa gắn đề —</option>{entranceExams.map(exam => <option key={exam.id} value={exam.id}>{exam.title} ({exam.code})</option>)}</select><span className="font-normal text-[#96848d]">Học viên tiếp nhận khóa này sẽ làm đề đã chọn.</span></label><div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Hủy</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy ? "Đang lưu…" : "Lưu khóa học"}</button></div></form></section></div>;
}

export function TuitionModal({ courses, students, classes=[], busy, onClose, onSubmit, admissionId, initialStudentId, initialCourseId, record }: { courses: Course[]; students: Student[]; classes?:CenterClass[]; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; admissionId?: number; initialStudentId?: number; initialCourseId?: number; record?:TuitionRecord }) {
  const [courseId, setCourseId] = useState(String(record?.courseId ?? initialCourseId ?? courses[0]?.id ?? ""));
  const [discountType, setDiscountType] = useState<"fixed" | "percent">(record?.discountType ?? "fixed");
  const [discountValue, setDiscountValue] = useState(String(record?.collectionType === "custom" ? (record.collectionValue ?? record.finalAmount) : (record?.discountValue ?? 0)));
  const [collectionType, setCollectionType] = useState<"course" | "month" | "percent" | "custom">(record?.collectionType ?? "month");
  const [collectionValue, setCollectionValue] = useState(String(record?.collectionValue ?? ""));
  const initialStudent = students.find(student => student.id === (record?.studentId ?? initialStudentId));
  const studentLabel = (student: Student) => `${student.code} · ${student.fullName}${student.phone ? ` · ${student.phone}` : ""}`;
  const [studentId, setStudentId] = useState(String(initialStudent?.id ?? ""));
  const [studentQuery, setStudentQuery] = useState(initialStudent ? studentLabel(initialStudent) : "");
  const [studentOpen, setStudentOpen] = useState(false);
  const studentKeyword = studentQuery.trim().toLowerCase();
  const visibleStudents = !studentOpen || studentQuery === (students.find(student => String(student.id) === studentId) ? studentLabel(students.find(student => String(student.id) === studentId)!) : "") ? students : students.filter(student => studentLabel(student).toLowerCase().includes(studentKeyword));
  const course = courses.find(item => item.id === Number(courseId));
  const discountInput = Math.max(0, Number(discountValue) || 0);
  const isCustomRecord = record?.collectionType === "custom";
  const discountAmount = isCustomRecord ? 0 : Math.min(course?.tuition ?? 0, discountType === "percent" ? Math.round((course?.tuition ?? 0) * discountInput / 100) : Math.round(discountInput));
  const finalAmount = isCustomRecord ? discountInput : Math.max(0, (course?.tuition ?? 0) - discountAmount);
  const createDiscount = Math.min(course?.tuition ?? 0, discountType === "percent" ? Math.round((course?.tuition ?? 0) * discountInput / 100) : Math.round(discountInput));
  const netTuition = Math.max(0, (course?.tuition ?? 0) - createDiscount);
  const enteredAmount = collectionType === "course" ? (course?.tuition ?? 0) : collectionType === "month" ? Math.round((course?.tuition ?? 0) / Math.max(1, course?.durationMonths ?? 1)) : collectionType === "percent" ? Math.round((course?.tuition ?? 0) * (Number(collectionValue) || 0) / 100) : Math.max(0, Number(collectionValue) || 0);
  const createPayable = Math.min(enteredAmount, netTuition);
  const createRemainder = Math.max(0, netTuition - createPayable);

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="tuition-modal-title" className="my-4 w-full max-w-xl rounded-2xl bg-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Thu học phí</p><h2 id="tuition-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">{record ? "Sửa phiếu học phí" : "Tạo phiếu học phí"}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div>
      <form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">{!record&&<><input type="hidden" name="collectionType" value={collectionType}/><input type="hidden" name="collectionValue" value={collectionValue}/></>}{admissionId && <input type="hidden" name="admissionId" value={admissionId}/>}<label className={label + " relative"}>Học viên *<input name="studentId" type="hidden" value={studentId} required/>{record ? <input readOnly value={studentLabel(initialStudent ?? { id: record.studentId, code: record.studentCode, fullName: record.studentName, phone: record.studentPhone, status: "active" })} className={input}/> : <input value={studentQuery} onChange={event => { setStudentQuery(event.target.value); setStudentId(""); setStudentOpen(true); }} onFocus={() => setStudentOpen(true)} onBlur={() => setTimeout(() => setStudentOpen(false), 150)} placeholder="Gõ tên, mã hoặc số điện thoại" className={input} aria-label="Tìm học viên" autoComplete="off"/>}{!record && studentOpen && <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border border-[#e8dfe3] bg-white shadow-lg">{visibleStudents.length ? visibleStudents.map(student => <button type="button" key={student.id} onMouseDown={event => event.preventDefault()} onClick={() => { setStudentId(String(student.id)); setStudentQuery(studentLabel(student)); setStudentOpen(false); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-[#f8e8eb]">{studentLabel(student)}</button>) : <p className="px-3 py-2 text-sm text-[#96848d]">Không có học viên phù hợp</p>}</div>}</label><label className={label}>Khóa học *<select name="courseId" required value={courseId} onChange={event => setCourseId(event.target.value)} disabled={!!record} className={input}><option value="" disabled>Chọn khóa học</option>{courses.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{record && <><input type="hidden" name="studentId" value={record.studentId}/><input type="hidden" name="courseId" value={record.courseId}/></>}<label className={label}>Gắn với lớp học<select name="classId" defaultValue={String(record?.classId ?? "")} className={input}><option value="">Chưa xếp lớp</option>{classes.filter(x=>x.courseName===course?.name).map(x=><option key={x.id} value={x.id}>{x.code}  · {x.name}</option>)}</select><span className="font-normal text-[#96848d]">Sau khi thu tiền, quản lý chỉ cần duyệt để xếp học viên vào lớp này.</span></label><label className={label}>Hình thức thanh toán<select name="paymentMethod" defaultValue={record?.paymentMethod || "cash"} className={input}><option value="cash">Tiền mặt</option><option value="bank_transfer">Chuyển khoản</option><option value="card">Thẻ</option><option value="other">Khác</option></select></label><div className="flex items-center justify-between rounded-xl bg-[#faf6f8] px-4 py-3"><span className="flex items-center gap-2 text-xs font-medium text-[#806d76]"><BookOpen size={15}/>Học phí khóa học</span><strong className="text-sm text-[#3d3036]">{formatMoney(course?.tuition ?? 0)}</strong></div>{record?<><input type="hidden" name="collectionType" value={collectionType}/><input type="hidden" name="collectionValue" value={collectionValue}/><div className="rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm text-[#6c5962]">Hình thức thu: <b>{collectionType==="custom"?"Số tiền tự nhập":collectionType==="month"?"Theo tháng":collectionType==="percent"?"Theo phần trăm học phí":"Toàn khóa"}</b></div><div className="grid gap-3 sm:grid-cols-[1fr_1.2fr]"><label className={label}>Hình thức thu / giảm giá<select name="discountType" value={discountType} onChange={event=>setDiscountType(event.target.value as "fixed"|"percent")} className={input}><option value="fixed">S&#7889; ti&#7873;n (&#8363;)</option><option value="percent">Ph&#7847;n tr&#259;m (%)</option></select></label><label className={label}>{discountType==="percent"?"Mức giảm (%)":record?.collectionType==="custom"?"Số tiền còn lại (₫)":"Số tiền giảm (₫)"}<input name="discountValue" type="number" min="0" max={discountType==="percent"?100:course?.tuition??0} step="1" value={discountValue} onChange={event=>setDiscountValue(event.target.value)} className={input}/></label></div><div className="space-y-2 rounded-xl border border-[#eee7ea] p-4"><div className="flex justify-between text-xs text-[#806d76]"><span>Gi&#7843;m gi&#225;</span><span>&#8722;{formatMoney(discountAmount)}</span></div><div className="flex justify-between border-t border-dashed border-[#e9dfe4] pt-3"><span className="text-sm font-semibold text-[#3d3036]">C&#7847;n thu</span><strong className="text-lg text-[#871827]">{formatMoney(finalAmount)}</strong></div></div></>:<><label className={label}>H&#236;nh th&#7913;c thu<select value={collectionType} onChange={event=>{setCollectionType(event.target.value as "course"|"month"|"percent"|"custom");setCollectionValue("");}} className={input}><option value="course">To&#224;n kh&#243;a</option><option value="month">Theo th&#225;ng</option><option value="percent">Theo ph&#7847;n tr&#259;m h&#7885;c ph&#237;</option><option value="custom">S&#7889; ti&#7873;n t&#7921; nh&#7853;p</option></select></label>{collectionType==="percent"&&<label className={label}>T&#7927; l&#7879; thu (%)<input name="collectionValueInput" type="number" min="1" max="100" step="1" required value={collectionValue} onChange={event=>setCollectionValue(event.target.value)} className={input}/></label>}{collectionType==="custom"&&<label className={label}>Số tiền thu (₫)<input name="collectionValueInput" type="number" min="1" step="1" required value={collectionValue} onChange={event=>setCollectionValue(event.target.value)} className={input} placeholder="Nhập số tiền"/></label>}<div className="grid gap-3 sm:grid-cols-[1fr_1.2fr]"><label className={label}>Giảm giá<select name="discountType" value={discountType} onChange={event=>setDiscountType(event.target.value as "fixed"|"percent")} className={input}><option value="fixed">Số tiền (₫)</option><option value="percent">Phần trăm (%)</option></select></label><label className={label}>{discountType==="percent"?"Mức giảm trên tổng (%)":"Số tiền giảm trên tổng (₫)"}<input name="discountValue" type="number" min="0" max={discountType==="percent"?100:course?.tuition??0} step="1" value={discountValue} onChange={event=>setDiscountValue(event.target.value)} className={input}/></label></div><div className="space-y-2 rounded-xl border border-[#eee7ea] bg-[#fcfafb] p-4"><div className="flex justify-between text-xs text-[#806d76]"><span>Học phí toàn khóa</span><span>{formatMoney(course?.tuition??0)}</span></div><div className="flex justify-between text-xs text-[#a35d36]"><span>Giảm giá trên tổng</span><span>−{formatMoney(createDiscount)}</span></div><div className="flex justify-between text-xs text-[#806d76]"><span>Học phí sau giảm</span><span>{formatMoney(netTuition)}</span></div>{collectionType==="month"&&<div className="flex justify-between text-xs text-[#806d76]"><span>Thời lượng</span><span>{course?.durationMonths??0} tháng</span></div>}<div className="flex justify-between border-t border-dashed border-[#e9dfe4] pt-3"><span className="text-sm font-semibold text-[#3d3036]">Số tiền đóng</span><strong className="text-lg text-[#871827]">{formatMoney(enteredAmount)}</strong></div><div className="flex justify-between"><span className="text-sm font-semibold text-[#3d3036]">Hóa đơn còn lại</span><strong className="text-lg text-[#3d3036]">{formatMoney(createRemainder)}</strong></div></div></>}<label className={label}>Ghi chú<textarea name="note" rows={2} defaultValue={record?.note ?? ""} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm outline-none focus:border-[#c77682]" placeholder="Ví dụ: ưu đãi đăng ký sớm"/></label>
        <div className="flex flex-wrap justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Hủy</button><button disabled={busy || !students.length || !course || discountInput > (discountType === "percent" ? 100 : course?.tuition ?? 0)} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy ? "Đang lưu…" : record ? "Lưu thay đổi" : "Tạo phiếu"}</button>{!record && <><button type="submit" data-intent="print" disabled={busy || !students.length || !course} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d] disabled:opacity-60">In hóa đơn</button><button type="submit" data-intent="confirm" disabled={busy || !students.length || !course || discountInput > (discountType === "percent" ? 100 : course?.tuition ?? 0)} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">Xác nhận thu</button></>}</div>
      </form>
    </section>
  </div>;
}


function PaymentModal({record,method,busy,onClose,onSubmit,onPrint}:{record:TuitionRecord;method:string;busy:boolean;onClose:()=>void;onSubmit:(amount:number,method:string)=>void;onPrint:(payment:TuitionPayment)=>void}){
  const due=Math.max(0,Number(record.finalAmount)-Number(record.paidAmount??0));
  const [amount,setAmount]=useState(String(due));
  const [paymentMethod,setPaymentMethod]=useState(method);
  const amountValue=Number(amount)||0;
  return <div className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}><section role="dialog" aria-modal="true" aria-labelledby="payment-modal-title" className="my-4 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><header className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Thu h&#7885;c ph&#237;</p><h2 id="payment-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">Ghi nh&#7853;n l&#7847;n thu</h2><p className="mt-1 text-xs text-[#96848d]">{record.studentName} &#183; {record.courseName} &#183; PT-{String(record.id).padStart(6,"0")}</p></div><button type="button" onClick={onClose} aria-label="&#272;&#243;ng" className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]"><X size={18}/></button></header><form onSubmit={event=>{event.preventDefault();onSubmit(amountValue,paymentMethod);}} className="space-y-4 p-5"><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-[#fcfafb] p-3"><p className="text-xs text-[#887780]">T&#7893;ng h&#243;a &#273;&#417;n</p><strong>{formatMoney(record.finalAmount)}</strong></div><div className="rounded-xl bg-[#fff5df] p-3"><p className="text-xs text-[#887780]">C&#242;n ph&#7843;i thu</p><strong className="text-[#9a6a13]">{formatMoney(due)}</strong></div></div>{Boolean(record.payments?.length)&&<div className="rounded-xl border border-[#eee7ea] p-3"><p className="mb-2 text-xs font-semibold">L&#7883;ch s&#7917; thu ti&#7873;n</p><div className="max-h-32 space-y-2 overflow-y-auto">{record.payments!.map(payment=><div key={payment.id} className="flex justify-between gap-3 text-xs"><span>{new Date(payment.paidAt).toLocaleString("vi-VN")} &#183; {payment.paidByName||payment.paidBy}</span><span className="flex items-center gap-2"><strong>{formatMoney(payment.amount)}</strong><button type="button" onClick={()=>onPrint(payment)} className="text-[#871827] underline">In phiếu</button></span></div>)}</div></div>}<label className="grid gap-1.5 text-xs font-semibold text-[#6c5962]">S&#7889; ti&#7873;n thu l&#7847;n n&#224;y<input autoFocus name="amount" type="number" min="1" max={due} step="1" required value={amount} onChange={event=>setAmount(event.target.value)} className={input}/></label><label className="grid gap-1.5 text-xs font-semibold text-[#6c5962]">H&#236;nh th&#7913;c thanh to&#225;n<select value={paymentMethod} onChange={event=>setPaymentMethod(event.target.value)} className={input}><option value="cash">Ti&#7873;n m&#7863;t</option><option value="bank_transfer">Chuy&#7875;n kho&#7843;n</option><option value="card">Th&#7867;</option><option value="other">Kh&#225;c</option></select></label><div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" disabled={busy} onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">H&#7911;y</button><button disabled={busy||amountValue<1||amountValue>due} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy?<>&#272;ang l&#432;u...</>:"Ghi nhận thu"}</button></div></form></section></div>;
}
