"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Users } from "lucide-react";

type RollStudent = { id: number; code: string; fullName: string; status: string; comment: string; saved: boolean; savedComment: string; editingComment: boolean };
type RollClass = { sessionId: number; sessionNumber: number; title: string; classId: number; code: string; name: string; room: string; startTime: string; endTime: string; capacity: number; students: RollStudent[] };

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const config = (window as Window & { HP_CENTER_CONFIG?: { restUrl: string; nonce: string } }).HP_CENTER_CONFIG;
  const endpoint = config ? config.restUrl.replace(/\/$/u, "") + url.replace(/^\/api(?=\/|$)/u, "") : url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(config ? { "X-WP-Nonce": config.nonce } : {}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể xử lý sĩ số.");
  return body as T;
}

export default function ClassRollPanel({ canManage }: { canManage: boolean }) {
  const [date, setDate] = useState(today);
  const [classes, setClasses] = useState<RollClass[]>([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const data = await request<{ classes: RollClass[] }>("/api/class-roll?date=" + encodeURIComponent(date));
      setClasses(data.classes.map(item => ({ ...item, students: item.students.map(student => ({ ...student, status: student.status || "", comment: student.comment || "", savedComment: student.comment || "", saved: Boolean(student.saved), editingComment: false })) })));
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể tải sĩ số."); }
  }, [date]);
  useEffect(() => { void load(); }, [load]);

  function setStatus(sessionId: number, studentId: number, status: "present" | "absent") {
    setClasses(current => current.map(item => item.sessionId === sessionId ? { ...item, students: item.students.map(student => {
      if (student.id !== studentId) return student;
      const nextStatus = student.status === status ? "" : status;
      return { ...student, status: nextStatus, comment: nextStatus === "absent" ? student.comment : "", saved: false, savedComment: nextStatus === "absent" ? student.savedComment : "", editingComment: nextStatus === "absent" };
    }) } : item));
    setMessage("");
  }
  function setComment(sessionId: number, studentId: number, comment: string) {
    setClasses(current => current.map(item => item.sessionId === sessionId ? { ...item, students: item.students.map(student => student.id === studentId ? { ...student, comment } : student) } : item));
    setMessage("");
  }
  function markAll(sessionId: number, status: "present" | "absent") {
    setClasses(current => current.map(item => item.sessionId === sessionId ? { ...item, students: item.students.map(student => {
      const unchanged = student.status === status;
      return { ...student, status, comment: status === "absent" ? student.comment : "", saved: unchanged && student.saved, savedComment: status === "absent" ? student.savedComment : "", editingComment: status === "absent" && !(unchanged && student.saved) };
    }) } : item));
    setMessage("");
  }
  function editComment(sessionId: number, studentId: number, editingComment: boolean) {
    setClasses(current => current.map(item => item.sessionId === sessionId ? { ...item, students: item.students.map(student => student.id === studentId ? { ...student, editingComment, comment: editingComment ? student.comment : student.savedComment } : student) } : item));
  }
  async function saveComment(sessionId: number, student: RollStudent) {
    setBusy(true); setError("");
    try {
      await request("/api/class-roll", { method: "POST", body: JSON.stringify({ date, entries: [{ sessionId, studentId: student.id, status: "absent", comment: student.comment }] }) });
      setMessage("Đã cập nhật lý do vắng.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể cập nhật lý do vắng."); }
    finally { setBusy(false); }
  }
  async function save() {
    const entries = classes.flatMap(item => item.students.filter(student => student.status === "present" || student.status === "absent").map(student => ({ sessionId: item.sessionId, studentId: student.id, status: student.status, comment: student.status === "absent" ? student.comment : "" })));
    if (!entries.length) { setError("Hãy chọn có mặt hoặc vắng trước khi lưu."); return; }
    setBusy(true); setError("");
    try {
      await request("/api/class-roll", { method: "POST", body: JSON.stringify({ date, entries }) });
      setMessage(`Đã lưu sĩ số ${entries.length} lượt điểm danh.`);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể lưu sĩ số."); }
    finally { setBusy(false); }
  }

  const enrolled = classes.reduce((sum, item) => sum + item.students.length, 0);
  const present = classes.reduce((sum, item) => sum + item.students.filter(student => student.status === "present").length, 0);
  const absent = classes.reduce((sum, item) => sum + item.students.filter(student => student.status === "absent").length, 0);

  return <div className="space-y-4">
    {error && <p role="alert" className="rounded-lg bg-[#fff4f4] px-3 py-2 text-sm text-[#a23848]">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-[#edf7f0] px-3 py-2 text-sm text-[#347958]">{message}</p>}
    <section className="flex flex-wrap items-center gap-3 rounded-xl border border-[#eee7ea] bg-white px-4 py-3">
      <label className="text-xs font-semibold text-[#6c5962]">Ngày học<input type="date" value={date} onChange={e => setDate(e.target.value)} className="ml-2 h-9 rounded-lg border border-[#e8dfe3] px-2 text-sm" /></label>
      <button type="button" onClick={() => void load()} aria-label="Tải lại sĩ số" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4]"><RefreshCw size={14} /></button>
      <div className="ml-auto flex flex-wrap gap-4 text-xs text-[#6c5962]"><span><strong className="text-[#2d2026]">{classes.length}</strong> lớp</span><span><strong className="text-[#367752]">{present}</strong> có mặt</span><span><strong className="text-[#a23848]">{absent}</strong> vắng</span><span><strong className="text-[#2d2026]">{enrolled}</strong> sĩ số</span></div>
      {canManage && <button type="button" disabled={busy || !classes.length} onClick={() => void save()} className="h-9 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white disabled:opacity-50">Lưu sĩ số</button>}
    </section>
    {!classes.length && <p className="rounded-xl border border-dashed border-[#eadfe4] bg-white px-4 py-10 text-center text-sm text-[#887780]">Ngày này không có buổi học nào trong khung chương trình.</p>}
    {classes.map(item => {
      const here = item.students.filter(student => student.status === "present").length;
      return <section key={item.sessionId} className="overflow-hidden rounded-xl border border-[#eee7ea] bg-white">
        <header className="flex flex-wrap items-center gap-2 border-b border-[#f0eaed] px-4 py-3">
          <Users size={16} className="text-[#871827]" />
          <div className="mr-auto min-w-0"><h2 className="truncate text-sm font-bold">{item.code} · {item.name}</h2><p className="text-[11px] text-[#96848d]">Buổi {item.sessionNumber}{item.title ? " · " + item.title : ""}{item.startTime ? ` · ${item.startTime}–${item.endTime}` : ""}{item.room ? " · " + item.room : ""}</p></div>
          <span className="rounded-full bg-[#f8e8eb] px-2.5 py-1 text-xs font-semibold text-[#871827]">{here}/{item.students.length} có mặt</span>
          {canManage && item.students.length > 0 && <><button type="button" onClick={() => markAll(item.sessionId, "present")} className="h-8 rounded-lg border border-[#c4e5d1] px-2 text-[11px] font-semibold text-[#367752]">Cả lớp có mặt</button><button type="button" onClick={() => markAll(item.sessionId, "absent")} className="h-8 rounded-lg border border-[#f0c6cc] px-2 text-[11px] font-semibold text-[#a23848]">Cả lớp vắng</button></>}
        </header>
        {item.students.length ? <div className="divide-y divide-[#f3edf0]">{item.students.map(student => <div key={student.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
          <div className="mr-auto min-w-0"><p className="truncate text-sm font-medium">{student.fullName}</p><p className="text-[11px] text-[#96848d]">{student.code}{student.status === "makeup" ? " · Học bù" : ""}</p></div>
          {canManage ? <div className="flex gap-1"><button type="button" onClick={() => setStatus(item.sessionId, student.id, "present")} className={"h-8 rounded-lg px-3 text-xs font-semibold " + (student.status === "present" ? "bg-[#367752] text-white" : "border border-[#eadfe4] text-[#5c4b53]")}>Có mặt</button><button type="button" onClick={() => setStatus(item.sessionId, student.id, "absent")} className={"h-8 rounded-lg px-3 text-xs font-semibold " + (student.status === "absent" ? "bg-[#a23848] text-white" : "border border-[#eadfe4] text-[#5c4b53]")}>Vắng</button></div> : <span className="text-xs font-semibold text-[#6c5962]">{student.status === "present" ? "Có mặt" : student.status === "absent" ? "Vắng" : student.status === "makeup" ? "Học bù" : "Chưa điểm danh"}</span>}
          {canManage && student.status === "absent" && student.saved && !student.editingComment && <div className="basis-full flex items-center justify-between gap-3 rounded-lg bg-[#fcfafb] px-3 py-2 text-xs"><span className="text-[#6c5962]">Lý do vắng: {student.comment || "Chưa nhập lý do"}</span><button type="button" onClick={() => editComment(item.sessionId, student.id, true)} className="shrink-0 rounded-md px-2 py-1 font-semibold text-[#871827] hover:bg-[#f8e8eb]">Sửa</button></div>}
          {canManage && student.status === "absent" && (!student.saved || student.editingComment) && <div className="basis-full grid gap-2"><label className="text-xs font-semibold text-[#6c5962]">Lý do vắng<textarea rows={2} maxLength={2000} value={student.comment} onChange={event => setComment(item.sessionId, student.id, event.target.value)} placeholder="Nhập lý do vắng" className="mt-1 w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm font-normal outline-none focus:border-[#c77682]" /></label>{student.saved && student.editingComment && <div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => editComment(item.sessionId, student.id, false)} className="rounded-lg border border-[#eadfe4] px-3 py-1.5 text-xs font-semibold text-[#75646c]">Hủy</button><button type="button" disabled={busy} onClick={() => void saveComment(item.sessionId, student)} className="rounded-lg bg-[#871827] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Lưu lý do</button></div>}</div>}
          {!canManage && student.status === "absent" && student.comment && <p className="basis-full text-xs text-[#887780]">Lý do vắng: {student.comment}</p>}
        </div>)}</div> : <p className="px-4 py-6 text-sm text-[#887780]">Lớp chưa có học viên.</p>}
      </section>;
    })}
  </div>;
}
