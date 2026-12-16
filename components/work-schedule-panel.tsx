"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { CalendarClock, ChevronLeft, ChevronRight, Clock3, Plus, RefreshCw, Trash2 } from "lucide-react";
import type { PermissionKey } from "@/lib/permissions";

type Assignment = { id: number; employeeId: number; employeeName: string; position: string; classId: number | null; className: string | null; workDate: string; startTime: string; endTime: string; assignmentType: string; note: string };
type WorkType = { code: string; name: string };
type Employee = { id: number; fullName: string; status: string };
type Classroom = { id: number; name: string; code: string; status: string };

const input = "h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none focus:border-[#c77682]";
const label = "grid gap-1.5 text-xs font-semibold text-[#6c5962]";
const fallbackTypes: WorkType[] = [{ code: "consulting", name: "Tư vấn" }, { code: "assistant", name: "Trợ giảng" }, { code: "lead_teacher", name: "Dạy chính" }];
const typeColors: Record<string, string> = {
  consulting: "border-[#d9c4ef] bg-[#f5edfc] text-[#70459a]",
  assistant: "border-[#c9def8] bg-[#edf5ff] text-[#3e6799]",
  lead_teacher: "border-[#c4e5d1] bg-[#edf8f1] text-[#367752]",
};
const typeColor = (code: string) => typeColors[code] ?? "border-[#eadfe4] bg-[#f7f4f5] text-[#6c5962]";
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const normalizedDate = (value: string) => { const raw = String(value); if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw; if (raw.includes("T")) return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(raw)); return raw.slice(0, 10); };
const monthLabel = (value: string) => new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value + "-01T12:00:00"));
const dateLabel = (value: string) => new Intl.DateTimeFormat("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value + "T12:00:00"));
function shiftMonth(value: string, amount: number) { const [y, m] = value.split("-").map(Number); const d = new Date(y, m - 1 + amount, 1, 12); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
function shiftDate(value: string, amount: number) { const d = new Date(value + "T12:00:00"); d.setDate(d.getDate() + amount); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function weekGrid(value: string) { const d = new Date(value + "T12:00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return Array.from({ length: 7 }, (_, i) => shiftDate(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"), i)); }
function monthGrid(value: string) { const [y, m] = value.split("-").map(Number); const start = new Date(y, m - 1, 1 - new Date(y, m - 1, 1, 12).getDay(), 12); return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }); }
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? config.restUrl.replace(/\/$/u, "") + url.replace(/^\/api(?=\/|$)/u, "") : url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(config ? { "X-WP-Nonce": config.nonce } : {}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý lịch làm việc.");
  return body as T;
}

export default function WorkSchedulePanel({ role, permissions }: { role: string; permissions: PermissionKey[] }) {
  const [selectedDate, setSelectedDate] = useState(today);
  const [month, setMonth] = useState(today().slice(0, 7));
  const [view, setView] = useState<"week" | "month">("week");
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([(new Date(today() + "T12:00:00").getDay() + 6) % 7]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [classes, setClasses] = useState<Classroom[]>([]);
  const [workTypes, setWorkTypes] = useState<WorkType[]>(fallbackTypes);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const canManage = role === "admin" || permissions.includes("work_schedule.manage");

  const load = useCallback(async () => {
    try {
      const months = view === "week" ? [...new Set(weekGrid(selectedDate).map(day => day.slice(0, 7)))] : [month];
      const results = await Promise.all(months.map(value => request<{ assignments: Assignment[]; workTypes?: WorkType[] }>("/api/work-assignments?month=" + encodeURIComponent(value))));
      setAssignments(results.flatMap(data => data.assignments).map(a => ({ ...a, workDate: normalizedDate(a.workDate) })));
      if (results[0]?.workTypes?.length) setWorkTypes(results[0].workTypes);
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể tải lịch làm việc."); }
  }, [month, selectedDate, view]);
  const loadOptions = useCallback(async () => {
    if (!canManage) return;
    try {
      const [employeeData, classData] = await Promise.all([request<{ employees: Employee[] }>("/api/employees"), request<{ classes: Classroom[] }>("/api/classes")]);
      setEmployees(employeeData.employees.filter(e => e.status === "active"));
      setClasses(classData.classes.filter(c => c.status === "active"));
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể tải danh sách nhân viên và lớp."); }
  }, [canManage]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void loadOptions(); }, [loadOptions]);

  const days = useMemo(() => monthGrid(month), [month]);
  const weekDays = useMemo(() => weekGrid(selectedDate), [selectedDate]);
  const dayAssignments = useMemo(() => assignments.filter(a => a.workDate === selectedDate).sort((a, b) => a.startTime.localeCompare(b.startTime)), [assignments, selectedDate]);
  const assignmentsFor = (day: string) => assignments.filter(a => a.workDate === day).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const typeName = (code: string) => workTypes.find(item => item.code === code)?.name ?? code;
  function selectDate(day: string) { setSelectedDate(day); setSelectedWeekdays([(new Date(day + "T12:00:00").getDay() + 6) % 7]); const nextMonth = day.slice(0, 7); if (nextMonth !== month) setMonth(nextMonth); }
  function goMonth(amount: number) { const next = shiftMonth(month, amount); setMonth(next); setSelectedDate(next + "-01"); }
  function goWeek(amount: number) { const next = shiftDate(weekDays[0], amount * 7); setSelectedDate(next); const nextMonth = next.slice(0, 7); if (nextMonth !== month) setMonth(nextMonth); }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const data = Object.fromEntries(new FormData(form).entries()); setBusy(true); setError("");
    try {
      const workDays = weekDays.filter((_, index) => selectedWeekdays.includes(index));
      if (!workDays.length) throw new Error("Chọn ít nhất một ngày trong tuần.");
      await request("/api/work-assignments", { method: "POST", body: JSON.stringify({ assignments: workDays.map(workDate => ({ ...data, employeeId: Number(data.employeeId), classId: data.classId ? Number(data.classId) : null, workDate })) }) });
      form.reset(); setMessage("Đã lưu phân công lịch làm việc."); await load();
    } catch (x) { setError(x instanceof Error ? x.message : "Không thể lưu phân công."); }
    finally { setBusy(false); }
  }
  async function remove(id: number) {
    setError("");
    try { await request("/api/work-assignments", { method: "PATCH", body: JSON.stringify({ id, action: "delete" }) }); setMessage("Đã xóa phân công."); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Không thể xóa phân công."); }
  }

  return <div className="space-y-5">
    {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <header className="flex flex-wrap items-center gap-3 border-b border-[#f0eaed] px-4 py-4 sm:px-5">
        <div className="mr-auto flex items-center gap-2"><CalendarClock size={19} className="text-[#871827]" /><h2 className="text-lg font-bold capitalize">{view === "week" ? dateLabel(weekDays[0]) + " – " + new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(weekDays[6] + "T12:00:00")) : monthLabel(month)}</h2></div>
        <div className="flex rounded-lg border border-[#eadfe4] p-0.5 text-xs"><button onClick={() => setView("week")} className={"rounded-md px-3 py-1.5 " + (view === "week" ? "bg-[#f7e8eb] font-semibold text-[#871827]" : "text-[#705763]")}>Tuần</button><button onClick={() => setView("month")} className={"rounded-md px-3 py-1.5 " + (view === "month" ? "bg-[#f7e8eb] font-semibold text-[#871827]" : "text-[#705763]")}>Tháng</button></div>
        <button onClick={() => { setSelectedDate(today()); setMonth(today().slice(0, 7)); setSelectedWeekdays([(new Date(today() + "T12:00:00").getDay() + 6) % 7]); }} className="h-9 rounded-lg border border-[#eadfe4] px-3 text-xs font-semibold text-[#705763]">Hôm nay</button>
        <button onClick={() => view === "week" ? goWeek(-1) : goMonth(-1)} aria-label={view === "week" ? "Tuần trước" : "Tháng trước"} className="grid size-9 place-items-center rounded-lg border border-[#eadfe4]"><ChevronLeft size={16} /></button>
        <button onClick={() => view === "week" ? goWeek(1) : goMonth(1)} aria-label={view === "week" ? "Tuần sau" : "Tháng sau"} className="grid size-9 place-items-center rounded-lg border border-[#eadfe4]"><ChevronRight size={16} /></button>
        <button onClick={() => void load()} aria-label="Tải lại lịch" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4]"><RefreshCw size={14} /></button>
      </header>
      {view === "month" ? <>
      <div className="grid grid-cols-7 border-b border-[#eee7ea] bg-[#fcfafb] text-center text-[11px] font-semibold text-[#887780]">{["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map(d => <div key={d} className="py-3">{d}</div>)}</div>
      <div className="grid grid-cols-7">{days.map(day => {
        const rows = assignmentsFor(day); const inMonth = day.slice(0, 7) === month; const isToday = day === today(); const isSelected = day === selectedDate;
        return <button type="button" key={day} onClick={() => selectDate(day)} className={"min-h-24 border-b border-r border-[#f0eaed] p-1.5 text-left align-top transition sm:min-h-32 sm:p-2 " + (isSelected ? "bg-[#fffafb] ring-1 ring-inset ring-[#c97884] " : "") + (inMonth ? "" : "bg-[#fcfafb]")}>
          <span className={"grid size-7 place-items-center rounded-full text-xs " + (isToday ? "bg-[#871827] font-bold text-white" : isSelected ? "font-bold text-[#871827]" : inMonth ? "text-[#493b42]" : "text-[#b9aeb3]")}>{Number(day.slice(-2))}</span>
          <div className="mt-1 space-y-1">{rows.slice(0, 3).map(a => <div key={a.id} className={"truncate rounded-md border px-1.5 py-1 text-[9px] leading-tight sm:text-[10px] " + typeColor(a.assignmentType)}><span className="font-semibold">{a.startTime.slice(0, 5)}</span> {a.employeeName}</div>)}{rows.length > 3 && <p className="px-1 text-[9px] font-semibold text-[#806d76]">+{rows.length - 3} lịch khác</p>}</div>
        </button>;
      })}</div>
      </> : <div className="overflow-x-auto"><div className="grid min-w-[840px] grid-cols-7">{weekDays.map((day, index) => {
        const rows = assignmentsFor(day); const isToday = day === today(); const isSelected = day === selectedDate;
        return <section key={day} className={"min-h-64 border-b border-r border-[#f0eaed] " + (isSelected ? "bg-[#fffafb] " : "")}>
          <button type="button" onClick={() => selectDate(day)} className="w-full border-b border-[#f0eaed] px-3 py-3 text-left hover:bg-[#fcf7f9]">
            <span className="block text-[10px] font-semibold uppercase text-[#96848d]">{["T2", "T3", "T4", "T5", "T6", "T7", "CN"][index]}</span>
            <span className={"mt-1 inline-grid size-8 place-items-center rounded-full text-sm " + (isToday ? "bg-[#871827] font-bold text-white" : isSelected ? "font-bold text-[#871827]" : "text-[#493b42]")}>{Number(day.slice(-2))}</span>
          </button>
          <div className="space-y-1.5 p-2">{rows.map(a => <div key={a.id} className={"rounded-lg border px-2 py-1.5 text-[10px] leading-snug " + typeColor(a.assignmentType)}><p className="font-bold">{a.startTime.slice(0, 5)}–{a.endTime.slice(0, 5)}</p><p className="mt-0.5 font-semibold">{a.employeeName}</p><p className="mt-0.5">{typeName(a.assignmentType)}{a.className ? " · " + a.className : ""}</p></div>)}
            {!rows.length && <button type="button" onClick={() => selectDate(day)} className="w-full rounded-md py-2 text-xs text-[#b0a1a7] hover:bg-white">+ Phân công</button>}</div>
        </section>;
      })}</div></div>}
      <div className="flex flex-wrap gap-4 border-t border-[#f0eaed] px-4 py-3 text-[10px] text-[#806d76] sm:px-5">{workTypes.map(item => <span key={item.code} className="inline-flex items-center gap-1.5"><i className={"size-2.5 rounded-full " + (item.code === "consulting" ? "bg-[#8b63ae]" : item.code === "assistant" ? "bg-[#5d8cc2]" : item.code === "lead_teacher" ? "bg-[#4f9668]" : "bg-[#9b8790]")} />{item.name}</span>)}</div>
    </section>
    <div className="grid gap-5 xl:grid-cols-[1fr_1.3fr]">
      <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white">
        <header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold capitalize">{dateLabel(selectedDate)}</h2><p className="mt-1 text-xs text-[#96848d]">{dayAssignments.length} phân công</p></header>
        {dayAssignments.length ? <div className="divide-y divide-[#f3edf0]">{dayAssignments.map(a => <article key={a.id} className="flex items-center gap-3 p-4">
          <span className={"grid size-10 shrink-0 place-items-center rounded-xl " + typeColor(a.assignmentType)}><Clock3 size={17} /></span>
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{a.employeeName}</strong><span className={"rounded-full border px-2 py-0.5 text-[10px] font-medium " + typeColor(a.assignmentType)}>{typeName(a.assignmentType)}</span></div>
            <p className="mt-1 text-xs text-[#887780]">{a.startTime.slice(0, 5)}–{a.endTime.slice(0, 5)}{a.className ? " · " + a.className : ""}{a.position ? " · " + a.position : ""}</p>{a.note && <p className="mt-1 text-xs text-[#9b8991]">{a.note}</p>}</div>
          {canManage && <button onClick={() => void remove(a.id)} title="Xóa phân công" className="grid size-9 place-items-center rounded-lg text-[#a23848] hover:bg-[#fff4f4]"><Trash2 size={15} /></button>}
        </article>)}</div> : <p className="p-8 text-center text-sm text-[#887780]">Chưa có phân công trong ngày này.</p>}
      </section>
      {canManage && <section className="rounded-2xl border border-[#eee7ea] bg-white p-5"><h2 className="font-bold">Thêm lịch · {new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short" }).format(new Date(selectedDate + "T12:00:00"))}</h2>
        <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2"><span className={label}>Áp dụng vào ngày trong tuần</span><div className="flex flex-wrap gap-2">{["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day, index) => <button type="button" key={day} onClick={() => setSelectedWeekdays(current => current.includes(index) ? current.filter(value => value !== index) : [...current, index].sort((a, b) => a - b))} className={"h-9 min-w-10 rounded-lg border px-3 text-xs font-semibold " + (selectedWeekdays.includes(index) ? "border-[#871827] bg-[#f8e8eb] text-[#871827]" : "border-[#eadfe4] text-[#806d76]")}>{day}</button>)}</div><span className="text-[10px] text-[#96848d]">Cùng khung giờ và nhân viên sẽ được tạo cho các ngày đã chọn trong tuần này.</span></div>
          <label className={label}>Nhân viên<select name="employeeId" required defaultValue="" className={input}><option value="" disabled>Chọn nhân viên</option>{employees.map(e => <option key={e.id} value={e.id}>{e.fullName}</option>)}</select></label>
          <label className={label}>Loại công việc<select name="assignmentType" required className={input}>{workTypes.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
          <label className={label}>Lớp (không bắt buộc)<select name="classId" defaultValue="" className={input}><option value="">Không gắn lớp</option>{classes.map(c => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2"><label className={label}>Bắt đầu<input name="startTime" type="time" required className={input} /></label><label className={label}>Kết thúc<input name="endTime" type="time" required className={input} /></label></div>
          <label className={label + " sm:col-span-2"}>Ghi chú<input name="note" className={input} placeholder="Địa điểm, nội dung hoặc ghi chú thêm" /></label>
          <button disabled={busy} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2"><Plus size={15} />Thêm phân công</button>
        </form>
      </section>}
    </div>
  </div>;
}

export function WorkTypesPanel() {
  const [types, setTypes] = useState<WorkType[]>(fallbackTypes);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const data = await request<{ workTypes?: WorkType[] }>("/api/work-assignments?date=" + encodeURIComponent(today()));
    if (data.workTypes?.length) setTypes(data.workTypes);
  }, []);
  useEffect(() => { void load().catch(err => setError(err instanceof Error ? err.message : "Không thể tải loại công việc.")); }, [load]);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await request("/api/work-assignments", { method: "POST", body: JSON.stringify({ action: "create_type", name: name.trim() }) });
      setName("");
      setMessage("Đã thêm loại công việc.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Không thể thêm loại công việc."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-5">
    {error && <p role="alert" className="rounded-xl bg-[#fff4f4] p-3 text-sm text-[#a23848]">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-[#edf7f0] p-3 text-sm text-[#347958]">{message}</p>}
    <section className="rounded-2xl border border-[#eee7ea] bg-white p-5">
      <h2 className="font-bold">Thêm loại công việc</h2>
      <form onSubmit={create} className="mt-4 flex flex-wrap items-end gap-3">
        <label className={label + " min-w-64 flex-1"}>Tên loại<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={80} className={input} placeholder="Ví dụ: Trực văn phòng"/></label>
        <button disabled={busy || name.trim().length < 2} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-50"><Plus size={15}/>Thêm vào danh mục</button>
      </form>
    </section>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white">
      <header className="border-b border-[#f0eaed] px-5 py-4"><h2 className="font-bold">Danh mục loại công việc</h2><p className="mt-1 text-xs text-[#96848d]">{types.length} loại dùng khi phân công lịch</p></header>
      <ul className="divide-y divide-[#f3edf0]">{types.map(item => <li key={item.code} className="flex items-center justify-between px-5 py-3 text-sm"><span className="font-semibold">{item.name}</span><span className="text-xs text-[#96848d]">{item.code}</span></li>)}</ul>
    </section>
  </div>;
}
