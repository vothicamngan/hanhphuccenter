"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Check, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { CourseModal, type Course, type EntranceExamOption } from "@/components/tuition-panel";
import { usePagedList } from "@/components/list-pager";

const formatMoney = (amount: number) => `${new Intl.NumberFormat("vi-VN").format(Number(amount) || 0)} ₫`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const wpConfig=(window as Window & {HP_CENTER_CONFIG?:{restUrl:string;nonce:string}}).HP_CENTER_CONFIG;
  const endpoint=wpConfig?`${wpConfig.restUrl.replace(/\/$/u,"")}${url.replace(/^\/api(?=\/|$)/u,"")}`:url;
  const response = await fetch(endpoint, { ...init, headers: { "Content-Type": "application/json", ...(wpConfig?{"X-WP-Nonce":wpConfig.nonce}:{}), ...(init?.headers ?? {}) }, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể tải danh sách khóa học.");
  return body as T;
}

export default function CoursePanel({canManage=true}:{canManage?:boolean}) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [courseModal, setCourseModal] = useState<Course | "new" | null>(null);
  const [entranceExams, setEntranceExams] = useState<EntranceExamOption[]>([]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [courseData, examData] = await Promise.all([
        request<{ courses: Course[] }>("/api/courses"),
        request<{ exams: EntranceExamOption[] }>("/api/entrance-exams").catch(() => ({ exams: [] as EntranceExamOption[] })),
      ]);
      setCourses(courseData.courses);
      setEntranceExams(examData.exams.filter(exam => exam.id > 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách khóa học.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3200);
    return () => clearTimeout(timer);
  }, [message]);
  const coursePage = usePagedList(courses, courses.map(course => course.id).join(","));

  async function saveCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!courseModal) return;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const editing = courseModal !== "new";
    try {
      await request("/api/courses", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          ...data,
          id: editing ? courseModal.id : undefined,
          tuition: Number(data.tuition),
          durationMonths: Number(data.durationMonths),
          entranceExamId: data.entranceExamId ? Number(data.entranceExamId) : 0,
          status: editing ? courseModal.status : "active",
        }),
      });
      setCourseModal(null);
      setMessage(editing ? "Đã cập nhật khóa học và học phí." : "Đã thêm khóa học.");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu khóa học.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleCourse(course: Course) {
    setError("");
    try {
      await request("/api/courses", {
        method: "PATCH",
        body: JSON.stringify({ ...course, status: course.status === "active" ? "inactive" : "active" }),
      });
      setMessage(course.status === "active" ? "Đã tạm ngưng khóa học." : "Đã mở lại khóa học.");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái khóa học.");
    }
  }

  return <div className="space-y-5">
    {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f0c6cc] bg-[#fff4f4] px-4 py-3 text-sm text-[#a23848]"><span className="flex-1">{error}</span><button onClick={() => setError("")} aria-label="Đóng thông báo lỗi"><X size={16}/></button></div>}
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4">
        <div><h2 className="font-bold">Danh mục khóa học</h2><p className="mt-1 text-xs text-[#96848d]">Quản lý nhóm khóa học, thời lượng và mức học phí</p></div>
        <div className="flex gap-2">
          <button onClick={() => void reload()} aria-label="Tải lại danh sách khóa học" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={14}/></button>
          {canManage&&<button onClick={() => setCourseModal("new")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#871827] px-3 text-xs font-semibold text-white hover:bg-[#6b111e]"><Plus size={14}/>Thêm khóa học</button>}
        </div>
      </div>
      {courses.length ? <div className="overflow-x-auto"><table className="w-full min-w-[670px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">KHÓA HỌC</th><th className="px-4 py-3">THỜI LƯỢNG</th><th className="px-4 py-3 text-right">HỌC PHÍ</th><th className="px-4 py-3">TRẠNG THÁI</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{coursePage.rows.map(course => <tr key={course.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><span className="block font-semibold">{course.name}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{course.category || "Chưa phân loại"}</span></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{course.billingUnit==="session"?`${course.lessonCount||course.durationMonths} buổi`:`${course.durationMonths} tháng`}</td><td className="px-4 py-3.5 text-right font-bold text-[#871827]">{formatMoney(course.tuition)}</td><td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${course.status === "active" ? "bg-[#eaf5ee] text-[#3b7959]" : "bg-[#f2eef0] text-[#8b7b82]"}`}>{course.status === "active" ? "Đang mở" : "Tạm ngưng"}</span></td><td className="px-4 py-3.5 text-right"><button disabled={!canManage} onClick={() => setCourseModal(course)} aria-label={`Sửa ${course.name}`} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]"><Pencil size={14}/></button><button disabled={!canManage} onClick={() => void toggleCourse(course)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{course.status === "active" ? "Tạm ngưng" : "Mở lại"}</button></td></tr>)}</tbody></table></div> : <div className="grid min-h-40 place-items-center p-6 text-center text-sm text-[#887780]">{loading ? "Đang tải khóa học…" : "Chưa có khóa học. Thêm khóa học để bắt đầu."}</div>}{coursePage.pager}
    </section>
    {canManage&&courseModal && <CourseModal course={courseModal === "new" ? null : courseModal} entranceExams={entranceExams} busy={busy} onClose={() => setCourseModal(null)} onSubmit={saveCourse}/>}
    {message && <div role="status" className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-2 rounded-xl bg-[#2d5444] px-4 py-3 text-sm font-medium text-white shadow-xl"><span className="grid size-6 place-items-center rounded-full bg-white/15"><Check size={14}/></span>{message}</div>}
  </div>;
}
