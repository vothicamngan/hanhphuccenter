"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ClipboardList, Headphones, RefreshCw, UserPlus, X } from "lucide-react";
import { EntranceTestModal } from "@/components/entrance-test-modal";
import { TuitionModal, type Course, type Student } from "@/components/tuition-panel";
import { usePagedList } from "@/components/list-pager";
import { normalizeSearchText } from "@/components/search-select";

type Admission = {
  id: number; studentId: number; studentCode: string; studentName: string; phone: string;
  guardianName: string; guardianPhone: string; courseId: number; courseName: string; tuition: number;
  referrerEmployeeId:number|null;referrerName:string|null;commissionPercent:number;
  status: "waiting_test" | "waiting_payment" | "waiting_class" | "assigned";
  tuitionRecordId: number | null; tuitionStatus: "paid" | "unpaid" | null; finalAmount: number | null;
  classId: number | null; className: string | null; createdAt: string;
};
type EmployeeOption={id:number;fullName:string;status:string};

const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
const label = "grid gap-1.5 text-xs font-semibold text-[#6c5962]";
const formatMoney = (amount: number) => `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const wpConfig=(window as Window & {HP_CENTER_CONFIG?:{restUrl:string;nonce:string}}).HP_CENTER_CONFIG;
  const endpoint=wpConfig?`${wpConfig.restUrl.replace(/\/$/u,"")}${url.replace(/^\/api(?=\/|$)/u,"")}`:url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(wpConfig?{"X-WP-Nonce":wpConfig.nonce}:{}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý yêu cầu.");
  return body as T;
}

const intakeStudentLabel = (student: Student) =>
  `${student.code} · ${student.fullName}${student.phone ? ` · ${student.phone}` : ""}`;

const intakeStudentHaystack = (student: Student) => {
  const extra = student as Student & { guardianName?: string; guardianPhone?: string };
  return `${student.code} ${student.fullName} ${student.phone} ${extra.guardianName ?? ""} ${extra.guardianPhone ?? ""}`;
};

export default function ReceptionPanel({ searchQuery = "", onOpenTuition, canRunEntranceTest, canManageIntake = true }: { searchQuery?: string; onOpenTuition: () => void; canRunEntranceTest: boolean; canManageIntake?: boolean }) {
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [feeAdmission, setFeeAdmission] = useState<Admission | null>(null);
  const [testAdmission, setTestAdmission] = useState<Admission | null>(null);

  const reload = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [admissionData, courseData, studentData, employeeData] = await Promise.all([
        request<{ admissions: Admission[] }>("/api/admissions"),
        request<{ courses: Course[] }>("/api/courses"),
        request<{ students: Student[] }>("/api/students"),
        request<{ employees: EmployeeOption[] }>("/api/employees"),
      ]);
      setAdmissions(admissionData.admissions);
      setCourses(courseData.courses);
      setStudents(studentData.students);
      setEmployees(employeeData.employees);
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể tải hồ sơ tiếp nhận."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { if (!message) return; const timer = setTimeout(() => setMessage(""), 3200); return () => clearTimeout(timer); }, [message]);
  const term = normalizeSearchText(searchQuery.trim());
  const listedAdmissions = useMemo(() => {
    const base = admissions.filter(row => row.status !== "waiting_class" && row.status !== "waiting_test");
    if (!term) return base;
    return base.filter(row =>
      normalizeSearchText(
        `${row.studentName} ${row.studentCode} ${row.phone} ${row.guardianName} ${row.courseName} ${row.referrerName ?? ""}`,
      ).includes(term),
    );
  }, [admissions, term]);
  const admissionPage = usePagedList(listedAdmissions, `${term}|${listedAdmissions.map(row => row.id).join(",")}`);

  async function createAdmission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      const studentId = data.studentId ? Number(data.studentId) : 0;
      await request("/api/admissions", {
        method: "POST",
        body: JSON.stringify({
          ...data,
          courseId: Number(data.courseId),
          studentId: studentId > 0 ? studentId : undefined,
          referrerEmployeeId: data.referrerEmployeeId ? Number(data.referrerEmployeeId) : null,
          commissionPercent: 0,
        }),
      });
      setNewOpen(false); setMessage("Đã tiếp nhận học viên. Hồ sơ đang chờ test đầu vào."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể tiếp nhận học viên."); }
    finally { setBusy(false); }
  }

  async function markTested(row: Admission) {
    setBusy(true); setError("");
    try {
      await request("/api/admissions", { method: "PATCH", body: JSON.stringify({ id: row.id, action: "tested" }) });
      setMessage("Đã hoàn tất test đầu vào. Tiếp theo lập phiếu học phí."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể cập nhật bước test."); }
    finally { setBusy(false); }
  }

  async function createTuition(event: FormEvent<HTMLFormElement>) {
    if (!feeAdmission) return;
    event.preventDefault(); setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await request("/api/tuition", { method: "POST", body: JSON.stringify({ ...data, studentId: Number(data.studentId), courseId: Number(data.courseId), admissionId: feeAdmission.id, discountValue: Number(data.discountValue || 0) }) });
      setFeeAdmission(null); setMessage("Đã lập phiếu. Khi xác nhận đã thu, hồ sơ sẽ chuyển sang chờ xếp lớp."); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể tạo phiếu học phí."); }
    finally { setBusy(false); }
  }

  const stages = [
    { key: "waiting_test", label: "Chờ test đầu vào", count: admissions.filter(row => row.status === "waiting_test").length, style: "bg-[#eef2f7] text-[#53657c]" },
    { key: "waiting_payment", label: "Chờ thu học phí", count: admissions.filter(row => row.status === "waiting_payment").length, style: "bg-[#fff5df] text-[#9a6a13]" },
    { key: "waiting_class", label: "Chờ xếp lớp", count: admissions.filter(row => row.status === "waiting_class").length, style: "bg-[#f8e8eb] text-[#871827]" },
    { key: "assigned", label: "Đã xếp lớp", count: admissions.filter(row => row.status === "assigned").length, style: "bg-[#eaf5ee] text-[#3b7959]" },
  ];

  return <div className="space-y-5">
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f0c6cc] bg-[#fff4f4] px-4 py-3 text-sm text-[#a23848]"><span className="flex-1">{error}</span><button onClick={() => setError("")} aria-label="Đóng thông báo lỗi"><X size={16}/></button></div>}
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#eee7ea] bg-white p-4 shadow-[0_6px_24px_rgba(61,25,39,.035)] sm:px-5"><div><h2 className="font-bold">Quy trình tiếp nhận học viên</h2><p className="mt-1 text-xs text-[#96848d]">Tiếp nhận → test đầu vào → thu học phí → xếp lớp</p></div><div className="flex gap-2">{canManageIntake && <><button onClick={onOpenTuition} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#eadfe4] px-3 text-xs font-semibold text-[#871827] hover:bg-[#fbf7f9]">Quản lý học phí<ArrowRight size={14}/></button><button onClick={() => setNewOpen(true)} disabled={!courses.some(course => course.status === "active")} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white hover:bg-[#6b111e] disabled:opacity-50"><UserPlus size={15}/>Tiếp nhận học viên</button></>}<button onClick={() => void reload()} aria-label="Tải lại" className="grid size-10 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={14}/></button></div></div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{stages.map(stage => <article key={stage.key} className="flex items-center justify-between rounded-2xl border border-[#eee7ea] bg-white px-4 py-3.5"><span className="text-xs font-medium text-[#806d76]">{stage.label}</span><strong className={`rounded-full px-3 py-1 text-xs ${stage.style}`}>{stage.count}</strong></article>)}</div>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center gap-2 border-b border-[#f0eaed] px-5 py-4"><ClipboardList size={17} className="text-[#871827]"/><div><h2 className="font-bold">Hồ sơ tiếp nhận</h2><p className="mt-1 text-xs text-[#96848d]">Thông tin học viên, khóa học đăng ký và bước đang xử lý{term ? " · Đang lọc theo ô tìm trên đầu trang" : ""}</p></div></div>{listedAdmissions.length ? <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">HỌC VIÊN</th><th className="px-4 py-3">KHÓA ĐĂNG KÝ</th><th className="px-4 py-3">TIẾN ĐỘ</th><th className="px-4 py-3">HỌC PHÍ</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{admissionPage.rows.map(row => <tr key={row.id} className="border-t border-[#f3edf0] align-middle"><td className="px-5 py-3.5"><span className="block font-semibold">{row.studentName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.studentCode} · {row.phone || "Chưa có số điện thoại"}{row.guardianName ? ` · PH: ${row.guardianName}` : ""}</span></td><td className="px-4 py-3.5"><span className="block text-xs font-medium text-[#5b4650]">{row.courseName}</span><span className="mt-1 block text-[10px] text-[#9b8991]">{formatMoney(row.tuition)}</span><span className="mt-1 block text-[10px] text-[#9b8991]">{row.referrerName?`Tiếp nhận: ${row.referrerName}`:"Chưa gắn nhân viên tiếp nhận"}</span></td><td className="px-4 py-3.5"><StagePill status={row.status}/>{row.status === "assigned" && row.className && <span className="mt-1 block text-[11px] text-[#77656d]">{row.className}</span>}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.tuitionRecordId ? <>{formatMoney(Number(row.finalAmount))}<span className={`ml-2 rounded-full px-2 py-1 text-[10px] ${row.tuitionStatus === "paid" ? "bg-[#eaf5ee] text-[#3b7959]" : "bg-[#fff5df] text-[#9a6a13]"}`}>{row.tuitionStatus === "paid" ? "Đã thu" : "Chưa thu"}</span></> : row.status === "waiting_test" ? "Chưa lập phiếu" : "Chưa tạo phiếu"}</td><td className="px-4 py-3.5 text-right">{row.status === "waiting_test" && <div className="flex flex-wrap justify-end gap-2">{canRunEntranceTest && <button type="button" onClick={() => setTestAdmission(row)} className="inline-flex items-center gap-1 rounded-lg bg-[#871827] px-3 py-2 text-xs font-semibold text-white"><Headphones size={13}/> Làm test</button>}{canManageIntake && <button type="button" disabled={busy} onClick={() => void markTested(row)} className="rounded-lg bg-[#f7e8eb] px-3 py-2 text-xs font-semibold text-[#871827] disabled:opacity-50">Bỏ qua test</button>}</div>}{canManageIntake && row.status === "waiting_payment" && !row.tuitionRecordId && <button onClick={() => setFeeAdmission(row)} className="rounded-lg bg-[#871827] px-3 py-2 text-xs font-semibold text-white">Tạo phiếu &amp; chọn giảm</button>}{canManageIntake && row.status === "waiting_payment" && row.tuitionRecordId && <button onClick={onOpenTuition} className="rounded-lg px-3 py-2 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Mở học phí</button>}</td></tr>)}</tbody></table></div> : <div className="grid min-h-44 place-items-center p-6 text-center text-sm text-[#887780]"><div><ClipboardList size={23} className="mx-auto mb-2 text-[#a64c59]"/>{loading ? "Đang tải hồ sơ…" : term ? "Không có hồ sơ nào khớp từ khóa tìm kiếm." : "Chưa có hồ sơ tiếp nhận đang chờ thu học phí hoặc đã xếp lớp."}</div></div>}{admissionPage.pager}</section>
    {newOpen && (
      <IntakeModal
        courses={courses.filter(course => course.status === "active")}
        students={students.filter(student => student.status !== "inactive")}
        employees={employees.filter(employee => employee.status === "active")}
        busy={busy}
        onClose={() => setNewOpen(false)}
        onSubmit={createAdmission}
      />
    )}
    {feeAdmission && <TuitionModal courses={courses.filter(course => course.id === feeAdmission.courseId)} students={students.filter(student => student.id === feeAdmission.studentId)} busy={busy} admissionId={feeAdmission.id} initialStudentId={feeAdmission.studentId} initialCourseId={feeAdmission.courseId} onClose={() => setFeeAdmission(null)} onSubmit={createTuition}/>}
    {testAdmission && <EntranceTestModal admissionId={testAdmission.id} studentName={testAdmission.studentName} courseName={testAdmission.courseName} canManage={canRunEntranceTest} onClose={() => setTestAdmission(null)} onDone={() => { setTestAdmission(null); setMessage("Đã hoàn tất test. Hồ sơ chuyển sang thu học phí."); void reload(); }} />}
    {message && <div role="status" className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-2 rounded-xl bg-[#2d5444] px-4 py-3 text-sm font-medium text-white shadow-xl"><span className="grid size-6 place-items-center rounded-full bg-white/15"><Check size={14}/></span>{message}</div>}
  </div>;
}

function StagePill({ status }: { status: Admission["status"] }) {
  const details = {
    waiting_test: ["Chờ test đầu vào", "bg-[#eef2f7] text-[#53657c]"],
    waiting_payment: ["Chờ thu học phí", "bg-[#fff5df] text-[#9a6a13]"],
    waiting_class: ["Chờ xếp lớp", "bg-[#f8e8eb] text-[#871827]"],
    assigned: ["Đã xếp lớp", "bg-[#eaf5ee] text-[#3b7959]"],
  } as const;
  const [title, style] = details[status];
  return <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${style}`}>{title}</span>;
}

function IntakeModal({
  courses,
  students,
  employees = [],
  busy,
  onClose,
  onSubmit,
}: {
  courses: Course[];
  students: Student[];
  employees?: EmployeeOption[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [studentId, setStudentId] = useState("");
  const [studentQuery, setStudentQuery] = useState("");
  const [studentOpen, setStudentOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [guardianName, setGuardianName] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const studentKeyword = normalizeSearchText(studentQuery.trim());
  const picked = students.find(student => String(student.id) === studentId);
  const pickedLabel = picked ? intakeStudentLabel(picked) : "";
  const visibleStudents = useMemo(() => {
    if (!studentOpen) return [];
    if (!studentKeyword || studentQuery === pickedLabel) return students.slice(0, 80);
    return students.filter(student => normalizeSearchText(intakeStudentHaystack(student)).includes(studentKeyword));
  }, [studentOpen, studentKeyword, studentQuery, pickedLabel, students]);

  function pickStudent(student: Student) {
    setStudentId(String(student.id));
    setStudentQuery(intakeStudentLabel(student));
    setPhone(student.phone || "");
    const extra = student as Student & { guardianName?: string; guardianPhone?: string };
    setGuardianName(extra.guardianName || "");
    setGuardianPhone(extra.guardianPhone || "");
    setStudentOpen(false);
  }

  function clearPickedStudent() {
    setStudentId("");
    setStudentQuery("");
    setStudentOpen(true);
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="intake-modal-title" className="my-4 w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#f0e9ed] px-5 py-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Hồ sơ đăng ký</p>
            <h2 id="intake-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">Tiếp nhận học viên</h2>
          </div>
          <button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18} /></button>
        </div>
        <form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">
          <input type="hidden" name="studentId" value={studentId} />
          <label className={label + " relative"}>
            Tìm học viên có sẵn
            <span className="font-normal text-[#96848d]">Gõ tên, mã hoặc số điện thoại</span>
            <input
              value={studentQuery}
              onChange={event => { setStudentQuery(event.target.value); setStudentId(""); setStudentOpen(true); }}
              onFocus={() => setStudentOpen(true)}
              onBlur={() => setTimeout(() => setStudentOpen(false), 150)}
              placeholder="Tìm học viên, mã, SĐT…"
              className={input}
              autoComplete="off"
              aria-label="Tìm học viên có sẵn"
            />
            {studentOpen && (
              <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border border-[#e8dfe3] bg-white shadow-lg">
                {!studentKeyword && students.length > visibleStudents.length ? (
                  <p className="border-b border-[#f0eaed] px-3 py-2 text-[11px] text-[#96848d]">Hiển thị {visibleStudents.length} học viên đầu — gõ tên, mã hoặc SĐT để lọc.</p>
                ) : null}
                {visibleStudents.length ? visibleStudents.map(student => (
                  <button
                    type="button"
                    key={student.id}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => pickStudent(student)}
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-[#f8e8eb]"
                  >
                    {intakeStudentLabel(student)}
                  </button>
                )) : <p className="px-3 py-2 text-sm text-[#96848d]">Không có học viên phù hợp</p>}
              </div>
            )}
          </label>
          {picked ? (
            <p className="text-xs text-[#5d9072]">
              Đang tiếp nhận học viên có sẵn: <strong>{picked.fullName}</strong> ({picked.code}) ·{" "}
              <button type="button" className="font-semibold text-[#871827] underline" onClick={clearPickedStudent}>Tiếp nhận học viên mới</button>
            </p>
          ) : (
            <label className={label}>
              Họ và tên học viên mới *
              <input name="fullName" required={!picked} className={input} placeholder="Nguyễn Minh Anh" />
            </label>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Điện thoại<input name="phone" value={phone} onChange={event => setPhone(event.target.value)} className={input} placeholder="09xx xxx xxx" /></label>
            <label className={label}>Khóa học đăng ký *<select name="courseId" required defaultValue="" className={input}><option value="" disabled>Chọn khóa học</option>{courses.map(course => <option key={course.id} value={course.id}>{course.name}</option>)}</select></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Tên phụ huynh/người liên hệ<input name="guardianName" value={guardianName} onChange={event => setGuardianName(event.target.value)} className={input} /></label>
            <label className={label}>Điện thoại phụ huynh<input name="guardianPhone" value={guardianPhone} onChange={event => setGuardianPhone(event.target.value)} className={input} /></label>
          </div>
          <label className={label}>Nhân viên tiếp nhận<select name="referrerEmployeeId" defaultValue="" className={input}><option value="">Không gắn nhân viên</option>{employees.map(employee => <option key={employee.id} value={employee.id}>{employee.fullName}</option>)}</select></label>
          <label className={label}>Ghi chú<textarea name="note" rows={2} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm outline-none focus:border-[#c77682]" placeholder="Thông tin cần lưu ý" /></label>
          <div className="rounded-xl bg-[#faf6f8] px-4 py-3 text-xs leading-5 text-[#806d76]">Sau khi lưu, hồ sơ sẽ ở trạng thái <strong>Chờ test đầu vào</strong>. Học phí chỉ được lập sau khi xác nhận đã test.</div>
          <div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4">
            <button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d]">Hủy</button>
            <button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-60">{busy ? "Đang lưu…" : "Lưu hồ sơ"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
