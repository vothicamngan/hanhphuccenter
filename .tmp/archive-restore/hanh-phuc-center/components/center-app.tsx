"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine, BookOpen, CalendarDays, Check, ChevronDown, Clock3,
  GraduationCap, LayoutDashboard, LogOut, Menu, Plus, Search, Users,
  UserRound, UserRoundCheck, UserCog, X, AlertCircle, CalendarCheck2, RefreshCw,
} from "lucide-react";
import TuitionPanel from "@/components/tuition-panel";
import CoursePanel from "@/components/course-panel";
import ReceptionPanel from "@/components/reception-panel";

type Screen = "Tổng quan"|"Chấm công"|"Nhân sự"|"Học viên"|"Lớp học"|"Khóa học"|"Người dùng"|"Học phí"|"Tiếp nhận";
type Employee = { id:number; code:string; fullName:string; phone:string; position:string; specialty:string; status:string };
type CenterUser = { id:number; email:string; fullName:string; role:"admin"|"manager"|"cashier"|"teacher"; employeeId:number|null; employeeName?:string|null; status:"active"|"inactive"; createdAt:string };
type Student = { id:number; code:string; fullName:string; phone:string; guardianName:string; guardianPhone:string; classNames:string|null; classId:number|null; note:string; status:string };
type Course = { id:number; name:string; category:string; durationMonths:number; tuition:number; status:string };
type CenterClass = { id:number; code:string; name:string; courseName:string; teacherId:number|null; teacherName:string|null; room:string; schedule:string; startTime:string; endTime:string; capacity:number; studentCount:number; status:string };
type AttendanceEntry = { employeeId:number; code:string; fullName:string; position:string; status:"present"|"absent"|null; lateMinutes:number|null; note:string|null; recordedByName?:string|null };
type Summary = { students:number; employees:number; classes:number; present:number; absent:number; lateMinutes:number };
type FormType = "employee"|"student"|"class";

const navItems: {label:Screen; icon:typeof LayoutDashboard; hint:string; adminOnly?:boolean}[] = [
  {label:"Tổng quan",icon:LayoutDashboard,hint:""},
  {label:"Tiếp nhận",icon:GraduationCap,hint:""},
  {label:"Học viên",icon:GraduationCap,hint:""},
  {label:"Lớp học",icon:BookOpen,hint:""},
  {label:"Khóa học",icon:BookOpen,hint:"Danh mục và mức học phí"},
  {label:"Học phí",icon:BookOpen,hint:"Phiếu thu và hóa đơn"},
  {label:"Chấm công",icon:CalendarCheck2,hint:""},
  {label:"Nhân sự",icon:UserRound,hint:""},
  {label:"Người dùng",icon:UserCog,hint:"",adminOnly:true},
];

const localToday = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const value = (type:string) => parts.find(part => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
};
const fmtDate = (value:string) => new Intl.DateTimeFormat("vi-VN", {weekday:"long", day:"numeric", month:"long", year:"numeric"}).format(new Date(`${value}T12:00:00`));
const fmtShortDate = (value:string) => new Intl.DateTimeFormat("vi-VN", {day:"2-digit", month:"2-digit", year:"numeric"}).format(new Date(`${value}T12:00:00`));

async function api<T>(url:string, init?:RequestInit):Promise<T> {
  const wpConfig=(window as Window & {HP_CENTER_CONFIG?:{restUrl:string;nonce:string}}).HP_CENTER_CONFIG;
  const endpoint=wpConfig?`${wpConfig.restUrl.replace(/\/$/u,"")}${url.replace(/^\/api(?=\/|$)/u,"")}`:url;
  const response = await fetch(endpoint, {...init, headers:{"Content-Type":"application/json", ...(wpConfig?{"X-WP-Nonce":wpConfig.nonce}:{}), ...(init?.headers ?? {})}, cache:"no-store"});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.message || "Không thể tải dữ liệu.");
  return body as T;
}

function initials(name?:string|null) {
  return (name ?? "").split(/\s+/).filter(Boolean).slice(-2).map(part=>part[0]).join("").toUpperCase() || "HP";
}

function Avatar({name, small=false}:{name?:string|null;small?:boolean}) {
  return <span className={`grid shrink-0 place-items-center rounded-full bg-[#f7e8eb] font-bold text-[#871827] ${small?"size-9 text-xs":"size-10 text-sm"}`}>{initials(name)}</span>;
}

function EmptyState({icon:Icon,title,detail,action}:{icon:typeof Users;title:string;detail:string;action?:React.ReactNode}) {
  return <div className="grid min-h-56 place-items-center p-8 text-center"><div><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#f7e9eb] text-[#871827]"><Icon size={21}/></span><h3 className="mt-4 font-semibold text-[#30232a]">{title}</h3><p className="mt-1 max-w-sm text-sm leading-6 text-[#887780]">{detail}</p>{action&&<div className="mt-4">{action}</div>}</div></div>;
}

export default function CenterApp({userName,userEmail,role,signOutHref}:{userName:string;userEmail:string;role:"admin"|"manager"|"cashier"|"teacher";signOutHref:string}) {
  const logoUrl=typeof window === "undefined" ? "/logo-mark.png" : (window as Window & {HP_CENTER_CONFIG?:{logoUrl?:string}}).HP_CENTER_CONFIG?.logoUrl ?? "/logo-mark.png";
  const isAdmin=role==="admin";
  const isTeacher=role==="teacher";
  const isCashier=role==="cashier";
  const [screen,setScreen] = useState<Screen>(isTeacher?"Học viên":isCashier?"Học phí":"Tổng quan");
  const [mobileNav,setMobileNav] = useState(false);
  const [summary,setSummary] = useState<Summary>({students:0,employees:0,classes:0,present:0,absent:0,lateMinutes:0});
  const [recentStudents,setRecentStudents] = useState<Student[]>([]);
  const [activeClasses,setActiveClasses] = useState<CenterClass[]>([]);
  const [employees,setEmployees] = useState<Employee[]>([]);
  const [centerUsers,setCenterUsers] = useState<CenterUser[]>([]);
  const [students,setStudents] = useState<Student[]>([]);
  const [courses,setCourses] = useState<Course[]>([]);
  const [classes,setClasses] = useState<CenterClass[]>([]);
  const [attendance,setAttendance] = useState<AttendanceEntry[]>([]);
  const [attendanceDate,setAttendanceDate] = useState(localToday());
  const [shift,setShift] = useState("Ca chính");
  const [reportMonth,setReportMonth] = useState(localToday().slice(0,7));
  const [report,setReport] = useState<Array<{employeeId:number;code:string;fullName:string;position:string;presentDays:number;absentDays:number;lateCount:number;lateMinutes:number}>>([]);
  const [attendanceTab,setAttendanceTab] = useState<"day"|"month">("day");
  const [search,setSearch] = useState("");
  const [formType,setFormType] = useState<FormType|null>(null);
  const [editing,setEditing] = useState<Record<string,unknown>|null>(null);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [userModalOpen,setUserModalOpen] = useState(false);

  const loadDashboard = useCallback(async()=>{
    try {
      const data = await api<{summary:Summary;recentStudents:Student[];activeClasses:CenterClass[]}>("/api/dashboard");
      setSummary(data.summary); setRecentStudents(data.recentStudents); setActiveClasses(data.activeClasses);
    } catch (err) { setError(err instanceof Error?err.message:"Không thể tải tổng quan."); }
  },[]);
  const loadEmployees = useCallback(async()=>{const data=await api<{employees:Employee[]}>('/api/employees');setEmployees(data.employees);},[]);
  const loadUsers = useCallback(async()=>{const data=await api<{users:CenterUser[]}>('/api/users');setCenterUsers(data.users);},[]);
  const loadStudents = useCallback(async()=>{const data=await api<{students:Student[]}>('/api/students');setStudents(data.students);},[]);
  const loadCourses = useCallback(async()=>{const data=await api<{courses:Course[]}>('/api/courses');setCourses(data.courses);},[]);
  const loadClasses = useCallback(async()=>{const data=await api<{classes:CenterClass[]}>('/api/classes');setClasses(data.classes);},[]);
  const loadAttendance = useCallback(async()=>{
    const data=await api<{entries:AttendanceEntry[]}>(`/api/attendance?date=${encodeURIComponent(attendanceDate)}&shift=${encodeURIComponent(shift)}`);
    setAttendance(data.entries.map(row=>({...row,lateMinutes:row.lateMinutes??0,note:row.note??""})));
  },[attendanceDate,shift]);
  const loadReport = useCallback(async()=>{
    const data=await api<{employees:typeof report}>(`/api/attendance/report?month=${encodeURIComponent(reportMonth)}`);
    setReport(data.employees);
  },[reportMonth]);

  useEffect(()=>{if(!isTeacher)void loadDashboard();},[loadDashboard,isTeacher]);
  useEffect(()=>{
    let active=true;
    setLoading(true); setError("");
    const run=async()=>{
      try {
        if(screen==="Nhân sự"&&!isTeacher) await loadEmployees();
        if(screen==="Học viên") {await Promise.all([loadStudents(),loadClasses()]);}
        if(screen==="Lớp học") {await Promise.all([loadClasses(),...(isTeacher?[]:[loadEmployees(),loadCourses()])]);}
        if(screen==="Khóa học"&&!isTeacher&&!isCashier) await loadCourses();
        if(screen==="Người dùng"&&isAdmin) await Promise.all([loadUsers(),loadEmployees()]);
        if(screen==="Chấm công") {
          if(attendanceTab==="day") await loadAttendance();
          else await loadReport();
        }
      } catch(err) { if(active) setError(err instanceof Error?err.message:"Không thể tải dữ liệu."); }
      finally { if(active) setLoading(false); }
    };
    void run(); return ()=>{active=false;};
  },[screen,attendanceTab,loadEmployees,loadStudents,loadCourses,loadClasses,loadAttendance,loadReport,loadUsers,isAdmin,isTeacher]);
  useEffect(()=>{if(message){const id=setTimeout(()=>setMessage(""),3200);return()=>clearTimeout(id);}},[message]);

  const filteredEmployees=useMemo(()=>employees.filter(x=>`${x.code} ${x.fullName} ${x.phone} ${x.position} ${x.specialty}`.toLowerCase().includes(search.toLowerCase())),[employees,search]);
  const filteredStudents=useMemo(()=>students.filter(x=>`${x.code} ${x.fullName} ${x.phone} ${x.guardianName} ${x.classNames??""}`.toLowerCase().includes(search.toLowerCase())),[students,search]);
  const filteredClasses=useMemo(()=>classes.filter(x=>`${x.code} ${x.name} ${x.courseName} ${x.teacherName??""} ${x.room}`.toLowerCase().includes(search.toLowerCase())),[classes,search]);
  const presentCount=attendance.filter(x=>x.status==="present").length;
  const absentCount=attendance.filter(x=>x.status==="absent").length;
  const lateCount=attendance.filter(x=>x.status==="present"&&Number(x.lateMinutes)>0).length;
  const lateTotal=attendance.reduce((sum,x)=>sum+(x.status==="present"?Number(x.lateMinutes)||0:0),0);

  function openForm(type:FormType,row?:Record<string,unknown>) { setFormType(type);setEditing(row??null);setError("");if(type==="student")void loadClasses();if(type==="class")void loadEmployees(); }
  function closeForm(){setFormType(null);setEditing(null);}
  async function saveForm(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(!formType)return; setBusy(true);setError("");
    const data=new FormData(event.currentTarget); const value=Object.fromEntries(data.entries());
    const payload={...value, id:editing?.id, ...(value.teacherId?{teacherId:Number(value.teacherId)}:{}), ...(value.classId?{classId:Number(value.classId)}:{}), ...(value.capacity?{capacity:Number(value.capacity)}:{})};
    const endpoint=formType==="employee"?"/api/employees":formType==="student"?"/api/students":"/api/classes";
    try {
      await api(endpoint,{method:editing?"PATCH":"POST",body:JSON.stringify(payload)});
      closeForm();setMessage(editing?"Đã cập nhật thông tin.":"Đã thêm dữ liệu mới.");
      if(formType==="employee")await loadEmployees(); if(formType==="student")await loadStudents();if(formType==="class")await loadClasses();await loadDashboard();
    } catch(err){setError(err instanceof Error?err.message:"Không thể lưu dữ liệu.");}
    finally{setBusy(false);}
  }
  async function createCenterUser(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");
    const value=Object.fromEntries(new FormData(event.currentTarget).entries());
    try{await api("/api/users",{method:"POST",body:JSON.stringify(value)});setUserModalOpen(false);setMessage("Đã cấp quyền đăng nhập cho tài khoản.");await loadUsers();}
    catch(err){setError(err instanceof Error?err.message:"Không thể tạo tài khoản.");}
    finally{setBusy(false);}
  }
  async function updateCenterUser(row:CenterUser,patch:Partial<CenterUser>) {
    try{await api("/api/users",{method:"PATCH",body:JSON.stringify({id:row.id,...patch})});setMessage("Đã cập nhật quyền truy cập.");await loadUsers();}
    catch(err){setError(err instanceof Error?err.message:"Không thể cập nhật tài khoản.");}
  }
  async function toggleStatus(type:"employee"|"student"|"class",row:Record<string,unknown>) {
    const endpoint=type==="employee"?"/api/employees":type==="student"?"/api/students":"/api/classes";
    const payload={...row,status:row.status==="active"?"inactive":"active"};
    try{await api(endpoint,{method:"PATCH",body:JSON.stringify(payload)});setMessage(row.status==="active"?"Đã chuyển sang trạng thái tạm ngưng.":"Đã kích hoạt lại.");if(type==="employee")await loadEmployees();if(type==="student")await loadStudents();if(type==="class")await loadClasses();await loadDashboard();}
    catch(err){setError(err instanceof Error?err.message:"Không thể cập nhật trạng thái.");}
  }
  function updateAttendance(employeeId:number,patch:Partial<AttendanceEntry>) {setAttendance(rows=>rows.map(row=>row.employeeId===employeeId?{...row,...patch}:row));}
  async function saveAttendance() {
    const entries=attendance.filter(row=>row.status).map(row=>({employeeId:row.employeeId,status:row.status,lateMinutes:row.status==="present"?Number(row.lateMinutes)||0:0,note:row.note??""}));
    if(!entries.length){setError("Chọn Có mặt hoặc Vắng mặt cho ít nhất một nhân sự.");return;}
    setBusy(true);setError("");
    try{await api("/api/attendance",{method:"POST",body:JSON.stringify({date:attendanceDate,shift,entries})});setMessage(`Đã lưu chấm công cho ${entries.length} nhân sự.`);await loadAttendance();await loadDashboard();}
    catch(err){setError(err instanceof Error?err.message:"Không thể lưu bảng chấm công.");}
    finally{setBusy(false);}
  }
  function exportReport(){
    const rows=[["Mã nhân sự","Họ tên","Vị trí","Ngày có mặt","Ngày vắng","Số lần trễ","Tổng phút trễ"],...report.map(x=>[x.code,x.fullName,x.position,x.presentDays,x.absentDays,x.lateCount,x.lateMinutes])];
    const csv="\uFEFF"+rows.map(row=>row.map(cell=>`"${String(cell??"").replaceAll('"','""')}"`).join(",")).join("\r\n");
    const link=document.createElement("a");link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));link.download=`bang-cong-${reportMonth}.csv`;link.click();URL.revokeObjectURL(link.href);
  }

  const dateLabel=new Intl.DateTimeFormat("vi-VN",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date(`${localToday()}T12:00:00`));
  const addLabel=isTeacher||isCashier?"":(screen==="Nhân sự"?"Thêm nhân sự":screen==="Học viên"?"Thêm học viên":screen==="Lớp học"?"Tạo lớp học":screen==="Người dùng"&&isAdmin?"Thêm tài khoản":"");

  return <main className="min-h-screen bg-[#f8f6f7] text-[#2a2025]">
    {mobileNav&&<button aria-label="Đóng menu" className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={()=>setMobileNav(false)}/>}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[258px] flex-col bg-[#711521] text-white transition-transform duration-200 ${mobileNav?"translate-x-0":"-translate-x-full lg:translate-x-0"}`}>
      <div className="flex h-[84px] items-center gap-3 border-b border-white/10 px-6">
        <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-[15px] bg-white p-1 shadow"><img src={logoUrl} alt="Hạnh Phúc Center" width={44} height={44} className="size-full object-contain"/></div>
        <div><p className="font-bold leading-tight tracking-wide">HẠNH PHÚC</p><p className="mt-0.5 text-[10px] font-semibold tracking-[.24em] text-[#ebc2d0]">CENTER</p></div>
        <button className="ml-auto rounded-lg p-2 text-white/70 hover:bg-white/10 lg:hidden" aria-label="Đóng menu" onClick={()=>setMobileNav(false)}><X size={18}/></button>
      </div>
      <div className="px-5 pb-2 pt-7 text-[10px] font-bold uppercase tracking-[.18em] text-[#d6aabb]">Trung tâm đào tạo</div>
      <nav className="space-y-1 px-3" aria-label="Điều hướng chính">
        {navItems.filter(item=>(!item.adminOnly||isAdmin)&&(!isTeacher||item.label==="Học viên"||item.label==="Chấm công")&&(!isCashier||item.label==="Học phí")).map(item=>{const Icon=item.icon;return <button key={item.label} onClick={()=>{setScreen(item.label);setSearch("");setMobileNav(false);setError("");}} className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left transition ${screen===item.label?"bg-white text-[#871827] shadow-[0_8px_20px_rgba(26,6,15,.15)]":"text-white/75 hover:bg-white/10 hover:text-white"}`}><span className={`grid size-9 place-items-center rounded-lg ${screen===item.label?"bg-[#f7e8eb] text-[#871827]":"bg-white/5 text-white/75 group-hover:bg-white/10"}`}><Icon size={18}/></span><span className="min-w-0"><span className="block text-sm font-semibold">{item.label}</span><span className={`mt-0.5 block truncate text-[10px] ${screen===item.label?"text-[#92707f]":"text-white/45"}`}>{item.hint}</span></span>{item.label==="Chấm công"&&summary.absent>0&&!isTeacher&&!isCashier&&<span className="ml-auto rounded-full bg-[#e6b548] px-2 py-0.5 text-[10px] font-bold text-[#573b06]">{summary.absent}</span>}</button>;})}
      </nav>
    </aside>

    <section className="min-h-screen lg:ml-[258px]">
      <header className="sticky top-0 z-20 flex h-[76px] items-center gap-3 border-b border-[#eee7ea] bg-white/90 px-4 backdrop-blur-xl sm:px-7">
        <button className="grid size-10 place-items-center rounded-xl border border-[#eee5e9] text-[#765b68] lg:hidden" onClick={()=>setMobileNav(true)} aria-label="Mở menu"><Menu size={19}/></button>
        <div className="hidden sm:block"><p className="text-[11px] font-semibold uppercase tracking-[.15em] text-[#a17b8b]">Hạnh Phúc Center</p><p className="mt-0.5 text-xs text-[#88747d]">Hệ thống quản lý trung tâm</p></div>
        <div className="relative ml-auto hidden w-full max-w-[330px] sm:block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#a68e98]" size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Tìm theo tên, mã, lớp..." className="h-10 w-full rounded-xl border border-[#eee6ea] bg-[#fbf9fa] pl-9 pr-3 text-sm outline-none transition focus:border-[#c77d88] focus:bg-white focus:ring-4 focus:ring-[#871827]/[.07]"/></div>
        <div className="ml-auto flex items-center gap-2 sm:ml-0 sm:border-l sm:border-[#eee7ea] sm:pl-4"><span className="hidden text-right sm:block"><span className="block text-xs font-semibold text-[#3f3037]">{userName}</span><span className="mt-0.5 block text-[10px] text-[#9a8790]"></span></span><Avatar name={userName}/><a href={signOutHref} target="_top" title="Sign out" aria-label="Sign out" className="grid size-9 place-items-center rounded-lg border border-[#eee5e9] text-[#765b68] transition hover:bg-[#fbf7f9] hover:text-[#871827]"><LogOut size={16}/></a></div>
      </header>
      <div className="mx-auto max-w-[1480px] p-4 sm:p-7 lg:p-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-1.5 flex items-center gap-2 text-xs font-medium capitalize text-[#9a7c89]"><CalendarDays size={14}/>{dateLabel}</p><h1 className="text-[26px] font-bold tracking-[-.03em] text-[#2d2026] sm:text-[32px]">{screen}</h1><p className="mt-1 text-sm text-[#887780]">{navItems.find(x=>x.label===screen)?.hint}</p></div>{addLabel&&<button onClick={()=>screen==="Người dùng"?setUserModalOpen(true):openForm(screen==="Nhân sự"?"employee":screen==="Học viên"?"student":"class")} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#871827] px-4 text-sm font-semibold text-white shadow-[0_6px_14px_rgba(103,26,57,.18)] transition hover:-translate-y-0.5 hover:bg-[#6b111e]"><Plus size={17}/>{addLabel}</button>}</div>
        {error&&<div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-[#f0c6cc] bg-[#fff4f4] px-4 py-3 text-sm text-[#a23848]"><AlertCircle size={17} className="mt-0.5 shrink-0"/><span>{error}</span><button className="ml-auto text-[#a23848]" aria-label="Đóng thông báo lỗi" onClick={()=>setError("")}><X size={16}/></button></div>}
        {screen==="Tổng quan"&&<Dashboard summary={summary} recentStudents={recentStudents} classes={activeClasses} today={localToday()} onGo={setScreen} loading={loading} onRefresh={()=>void loadDashboard()}/>}
        {screen==="Chấm công"&&<section>
          <div className="mb-5 flex flex-wrap gap-2"><button onClick={()=>setAttendanceTab("day")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${attendanceTab==="day"?"bg-[#871827] text-white shadow":"border border-[#eadfe4] bg-white text-[#705763] hover:bg-[#fbf7f9]"}`}>Chấm công trong ngày</button><button onClick={()=>setAttendanceTab("month")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${attendanceTab==="month"?"bg-[#871827] text-white shadow":"border border-[#eadfe4] bg-white text-[#705763] hover:bg-[#fbf7f9]"}`}>Tổng hợp tháng</button></div>
          {attendanceTab==="day"?<AttendancePanel date={attendanceDate} setDate={setAttendanceDate} shift={shift} setShift={setShift} entries={attendance} updateEntry={updateAttendance} present={presentCount} absent={absentCount} lateCount={lateCount} lateTotal={lateTotal} onSave={saveAttendance} busy={busy} loading={loading} onReload={()=>void loadAttendance()} readOnly={isTeacher} editable={attendanceDate===localToday()}/>:<ReportPanel month={reportMonth} setMonth={setReportMonth} rows={report} onExport={exportReport} loading={loading}/>}
        </section>}
        {screen==="Nhân sự"&&<EmployeePanel rows={filteredEmployees} loading={loading} onEdit={row=>openForm("employee",row as unknown as Record<string,unknown>)} onToggle={row=>void toggleStatus("employee",row as unknown as Record<string,unknown>)}/>}
        {screen==="Học viên"&&<StudentPanel rows={filteredStudents} loading={loading} readOnly={isTeacher} classes={classes} onRefresh={async()=>{await Promise.all([loadStudents(),loadClasses()]);}} onEdit={row=>openForm("student",row as unknown as Record<string,unknown>)} onToggle={row=>void toggleStatus("student",row as unknown as Record<string,unknown>)}/>}
        {screen==="Lớp học"&&!isTeacher&&<ClassPanel rows={filteredClasses} loading={loading} onEdit={row=>openForm("class",row as unknown as Record<string,unknown>)} onToggle={row=>void toggleStatus("class",row as unknown as Record<string,unknown>)}/>}
        {screen==="Khóa học"&&!isTeacher&&!isCashier&&<CoursePanel/>}
        {screen==="Người dùng"&&isAdmin&&<UsersPanel rows={centerUsers} currentEmail={userEmail} onToggle={row=>void updateCenterUser(row,{status:row.status==="active"?"inactive":"active"})} onRole={row=>void updateCenterUser(row,{role:row.role==="admin"?"manager":"admin"})}/>}
        {screen==="Học phí"&&!isTeacher&&<TuitionPanel canUndoPaid={isAdmin||role==="manager"}/>}
        {screen==="Tiếp nhận"&&!isTeacher&&<ReceptionPanel onOpenTuition={()=>setScreen("Học phí")}/>}
      </div>
    </section>
    {formType&&<DataModal type={formType} editing={editing} employees={employees} classes={classes} courses={courses} onClose={closeForm} onSubmit={saveForm} busy={busy} error={error}/>}
    {userModalOpen&&<UserModal onClose={()=>setUserModalOpen(false)} onSubmit={createCenterUser} busy={busy} error={error} employees={employees}/>}
    {message&&<div role="status" className="fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-2 rounded-xl bg-[#2d5444] px-4 py-3 text-sm font-medium text-white shadow-xl"><span className="grid size-6 place-items-center rounded-full bg-white/15"><Check size={14}/></span>{message}</div>}
  </main>;
}

function Dashboard({summary,recentStudents,classes,today,onGo,loading,onRefresh}:{summary:Summary;recentStudents:Student[];classes:CenterClass[];today:string;onGo:(screen:Screen)=>void;loading:boolean;onRefresh:()=>void}) {
  const cards=[
    {label:"Học viên đang học",value:summary.students,sub:"Hồ sơ đang hoạt động",icon:GraduationCap,tone:"rose"},
    {label:"Nhân sự hoạt động",value:summary.employees,sub:"Giáo viên và nhân viên",icon:Users,tone:"blue"},
    {label:"Lớp đang mở",value:summary.classes,sub:"Lớp học hiện tại",icon:BookOpen,tone:"gold"},
    {label:"Có mặt hôm nay",value:summary.present,sub:`${summary.absent} vắng • ${summary.lateMinutes} phút trễ`,icon:UserRoundCheck,tone:"green"},
  ];
  return <>
    <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">{cards.map(card=>{const Icon=card.icon;return <article key={card.label} className="rounded-2xl border border-[#eee7ea] bg-white p-5 shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-[#8d7b83]">{card.label}</p><p className="mt-2 text-[30px] font-bold tracking-tight text-[#2c2026]">{loading?"—":card.value}</p></div><span className={`grid size-11 place-items-center rounded-xl ${card.tone==="rose"?"bg-[#f8e8eb] text-[#871827]":card.tone==="blue"?"bg-[#eaf1fa] text-[#37648e]":card.tone==="gold"?"bg-[#fbf2df] text-[#947023]":"bg-[#e8f4ed] text-[#3b7859]"}`}><Icon size={20}/></span></div><p className="mt-3 text-[11px] text-[#9b8991]">{card.sub}</p></article>;})}</div>
    <div className="mt-6 grid gap-6 2xl:grid-cols-[minmax(0,1.4fr)_minmax(330px,.8fr)]">
      <article className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4 sm:px-6"><div><h2 className="font-bold text-[#30232a]">Học viên mới</h2><p className="mt-1 text-xs text-[#96848d]">Các hồ sơ được thêm gần đây</p></div><button onClick={()=>onGo("Học viên")} className="text-xs font-semibold text-[#871827] hover:underline">Mở danh sách <span aria-hidden="true">→</span></button></div>{recentStudents.length?<div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-6 py-3">HỌC VIÊN</th><th className="px-4 py-3">ĐIỆN THOẠI</th><th className="px-4 py-3">LỚP ĐANG HỌC</th><th className="px-4 py-3">TRẠNG THÁI</th></tr></thead><tbody>{recentStudents.slice(0,5).map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-6 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold text-[#3d3036]">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}</span></span></div></td><td className="px-4 py-3.5 text-xs text-[#73636b]">{row.phone||"—"}</td><td className="px-4 py-3.5 text-xs text-[#73636b]">{row.classNames||"Chưa xếp lớp"}</td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td></tr>)}</tbody></table></div>:<EmptyState icon={GraduationCap} title="Chưa có hồ sơ học viên" detail="Thêm học viên để bắt đầu quản lý danh sách và xếp lớp." action={<button onClick={()=>onGo("Học viên")} className="rounded-lg bg-[#f7e8eb] px-3 py-2 text-xs font-semibold text-[#871827]">Thêm học viên</button>}/>}</article>
      <article className="rounded-2xl border border-[#eee7ea] bg-white p-5 shadow-[0_6px_24px_rgba(61,25,39,.035)] sm:p-6"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-bold text-[#30232a]">Chấm công hôm nay</h2><p className="mt-1 text-xs capitalize text-[#96848d]">{fmtDate(today)}</p></div><span className="grid size-10 place-items-center rounded-xl bg-[#f8e8eb] text-[#871827]"><Clock3 size={18}/></span></div><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-[#f5faf7] p-4"><p className="text-[11px] font-medium text-[#71867a]">Có mặt</p><p className="mt-1 text-2xl font-bold text-[#317554]">{summary.present}</p></div><div className="rounded-xl bg-[#fff7f4] p-4"><p className="text-[11px] font-medium text-[#a17b69]">Vắng mặt</p><p className="mt-1 text-2xl font-bold text-[#b75b46]">{summary.absent}</p></div></div><div className="mt-3 flex items-center justify-between rounded-xl border border-[#f0e8ec] px-4 py-3"><span className="text-xs text-[#7d6b74]">Tổng phút đi trễ</span><span className="font-bold text-[#871827]">{summary.lateMinutes} phút</span></div><button onClick={()=>onGo("Chấm công")} className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#871827] text-xs font-semibold text-white transition hover:bg-[#6b111e]"><CalendarCheck2 size={15}/> Mở bảng chấm công</button><button onClick={onRefresh} className="mt-2 inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl text-xs font-medium text-[#8d7882] hover:bg-[#faf6f8]"><RefreshCw size={13}/> Làm mới số liệu</button></article>
    </div>
    <article className="mt-6 overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4 sm:px-6"><div><h2 className="font-bold text-[#30232a]">Lớp đang mở</h2><p className="mt-1 text-xs text-[#96848d]">Thông tin lớp và giáo viên phụ trách</p></div><button onClick={()=>onGo("Lớp học")} className="text-xs font-semibold text-[#871827] hover:underline">Quản lý lớp →</button></div>{classes.length?<div className="grid gap-px bg-[#f0eaed] sm:grid-cols-2 2xl:grid-cols-3">{classes.slice(0,6).map(row=><div key={row.id} className="flex items-start gap-3 bg-white p-5"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#f6e8eb] text-[#871827]"><BookOpen size={17}/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><p className="truncate text-sm font-semibold text-[#3d3036]">{row.name}</p><span className="text-[10px] font-semibold text-[#a18c95]">{row.code}</span></div><p className="mt-1 truncate text-xs text-[#887780]">{row.courseName}</p><p className="mt-2 text-[11px] text-[#9a8790]">{row.teacherName||"Chưa phân công"} · {row.schedule||"Chưa có lịch"} · {row.studentCount}/{row.capacity} học viên</p></div></div>)}</div>:<EmptyState icon={BookOpen} title="Chưa có lớp học" detail="Tạo lớp đầu tiên và gán giáo viên để theo dõi lịch học." action={<button onClick={()=>onGo("Lớp học")} className="rounded-lg bg-[#f7e8eb] px-3 py-2 text-xs font-semibold text-[#871827]">Tạo lớp học</button>}/>}</article>
  </>;
}

function AttendancePanel({date,setDate,shift,setShift,entries,updateEntry,present,absent,lateCount,lateTotal,onSave,busy,loading,onReload,readOnly=false,editable=true}:{date:string;setDate:(value:string)=>void;shift:string;setShift:(value:string)=>void;entries:AttendanceEntry[];updateEntry:(id:number,patch:Partial<AttendanceEntry>)=>void;present:number;absent:number;lateCount:number;lateTotal:number;onSave:()=>void;busy:boolean;loading:boolean;onReload:()=>void;readOnly?:boolean;editable?:boolean}) {
  const marked=entries.filter(x=>x.status).length;
  if(readOnly) return <section className="rounded-2xl border border-[#eee7ea] bg-white p-5 shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">Chấm công cá nhân</h2><p className="mt-1 text-xs text-[#96848d]">Chỉ xem thông tin chấm công của tài khoản đang đăng nhập.</p></div><div className="flex gap-2"><input aria-label="Ngày chấm công" type="date" value={date} onChange={e=>setDate(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] px-3 text-sm"/><select aria-label="Ca làm việc" value={shift} onChange={e=>setShift(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] px-3 text-sm"><option>Ca chính</option><option>Ca sáng</option><option>Ca chiều</option><option>Ca tối</option></select><button onClick={onReload} aria-label="Tải lại" className="grid size-10 place-items-center rounded-lg border border-[#eee5e9]"><RefreshCw size={15}/></button></div></div>{entries.length?entries.map(row=><div key={row.employeeId} className="mt-4 flex items-center justify-between rounded-xl bg-[#faf6f8] px-4 py-3"><div><p className="font-semibold">{row.fullName}</p><p className="mt-1 text-xs text-[#96848d]">{row.code} · {row.position}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${row.status==="present"?"bg-[#eaf5ee] text-[#3b7959]":row.status==="absent"?"bg-[#fff0eb] text-[#b65d48]":"bg-[#f2eef0] text-[#8b7b82]"}`}>{row.status==="present"?`Có mặt${row.lateMinutes?` · Trễ ${row.lateMinutes} phút`:""}`:row.status==="absent"?"Vắng mặt":"Chưa chấm"}</span></div>):<p className="mt-5 text-sm text-[#887780]">Tài khoản này chưa liên kết với hồ sơ giáo viên.</p>}</section>;
  return <>
    {!editable&&<div role="status" className="mb-4 rounded-xl border border-[#f1ddb7] bg-[#fff9ea] px-4 py-3 text-sm text-[#8e681e]">Chấm công chỉ được chỉnh sửa trong ngày hiện tại. Ngày đã qua hoặc ngày tương lai chỉ được xem.</div>}
    <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Có mặt",present,"text-[#317554]","bg-[#e8f4ed]"],["Vắng mặt",absent,"text-[#b75b46]","bg-[#fff0eb]"],["Đi trễ",lateCount,"text-[#a57118]","bg-[#fbf2df]"],["Tổng phút trễ",`${lateTotal} phút`,"text-[#871827]","bg-[#f8e8eb]"]].map(([label,value,color,bg])=><div key={String(label)} className="flex items-center justify-between rounded-2xl border border-[#eee7ea] bg-white px-4 py-3.5"><span className="text-xs font-medium text-[#85727b]">{label}</span><span className={`rounded-lg px-3 py-1.5 text-sm font-bold ${bg} ${color}`}>{value}</span></div>)}</div>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-end gap-3 border-b border-[#f0eaed] p-4 sm:p-5"><label className="grid gap-1.5 text-[11px] font-semibold text-[#806d76]">Ngày chấm công<input type="date" value={date} onChange={e=>setDate(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] bg-white px-3 text-sm text-[#403138] outline-none focus:border-[#c77d88]"/></label><label className="grid gap-1.5 text-[11px] font-semibold text-[#806d76]">Ca làm việc<select value={shift} onChange={e=>setShift(e.target.value)} className="h-10 min-w-36 rounded-lg border border-[#e9dfe4] bg-white px-3 text-sm text-[#403138] outline-none focus:border-[#c77d88]"><option>Ca chính</option><option>Ca sáng</option><option>Ca chiều</option><option>Ca tối</option></select></label><div className="ml-auto flex items-center gap-2"><span className="hidden text-xs text-[#9a8790] sm:block">Đã chấm {marked}/{entries.length}</span><button onClick={onReload} aria-label="Tải lại bảng" className="grid size-10 place-items-center rounded-lg border border-[#eee5e9] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={15}/></button><button onClick={onSave} disabled={busy||loading||!entries.length||!editable} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white transition hover:bg-[#6b111e] disabled:cursor-not-allowed disabled:opacity-50"><Check size={15}/>{busy?"Đang lưu…":"Lưu bảng công"}</button></div></div>
      {entries.length?<div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">NHÂN SỰ</th><th className="px-3 py-3">TRẠNG THÁI</th><th className="px-3 py-3">SỐ PHÚT TRỄ</th><th className="px-3 py-3">GHI CHÚ</th><th className="px-3 py-3">NGƯỜI GHI NHẬN</th></tr></thead><tbody>{entries.map(row=><tr key={row.employeeId} className="border-t border-[#f3edf0] align-middle"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold text-[#3d3036]">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}{row.position?` · ${row.position}`:""}</span></span></div></td><td className="px-3 py-3.5"><div className="flex gap-1.5"><button onClick={()=>updateEntry(row.employeeId,{status:"present",lateMinutes:row.status==="present"?row.lateMinutes??0:0})} disabled={!editable} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${row.status==="present"?"bg-[#e7f3ec] text-[#347958] ring-1 ring-[#b5d8c3]":"border border-[#eee5e9] bg-white text-[#84737b] hover:bg-[#f8fbf9]"}`}>Có mặt</button><button onClick={()=>updateEntry(row.employeeId,{status:"absent",lateMinutes:0})} disabled={!editable} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${row.status==="absent"?"bg-[#fff0eb] text-[#b65d48] ring-1 ring-[#f1c8bc]":"border border-[#eee5e9] bg-white text-[#84737b] hover:bg-[#fff9f7]"}`}>Vắng mặt</button></div>{!row.status&&<span className="mt-1.5 block text-[10px] text-[#b98545]">Chưa chấm</span>}</td><td className="px-3 py-3.5"><div className="flex items-center gap-2"><input type="number" min="0" max="1440" value={row.status==="present"?row.lateMinutes??0:0} disabled={!editable||row.status!=="present"} onChange={e=>updateEntry(row.employeeId,{lateMinutes:Math.max(0,Number(e.target.value)||0)})} className="h-9 w-[84px] rounded-lg border border-[#e9dfe4] px-2.5 text-sm outline-none focus:border-[#c77d88] disabled:bg-[#f8f6f7] disabled:text-[#b6a8ae]"/><span className="text-xs text-[#9b8991]">phút</span></div></td><td className="px-3 py-3.5"><input value={row.note??""} disabled={!editable} onChange={e=>updateEntry(row.employeeId,{note:e.target.value})} placeholder={row.status==="absent"?"Lý do vắng…":"Ghi chú…"} className="h-9 w-48 rounded-lg border border-[#eee5e9] px-3 text-xs outline-none placeholder:text-[#b5a5ac] focus:border-[#c77d88]"/></td><td className="px-3 py-3.5 text-xs text-[#897780]">{row.recordedByName||"—"}</td></tr>)}</tbody></table><div className="border-t border-[#f0eaed] bg-[#fdfbfc] px-5 py-3 text-[11px] text-[#96848d]"></div></div>:<EmptyState icon={UserRoundCheck} title={loading?"Đang tải danh sách…":"Chưa có nhân sự để chấm công"} detail="Thêm nhân sự đang hoạt động trước, sau đó danh sách sẽ xuất hiện tại đây."/>}
    </section>
  </>;
}

function ReportPanel({month,setMonth,rows,onExport,loading}:{month:string;setMonth:(value:string)=>void;rows:Array<{employeeId:number;code:string;fullName:string;position:string;presentDays:number;absentDays:number;lateCount:number;lateMinutes:number}>;onExport:()=>void;loading:boolean}) {
  const total=rows.reduce((x,row)=>({present:x.present+Number(row.presentDays||0),absent:x.absent+Number(row.absentDays||0),late:x.late+Number(row.lateCount||0),minutes:x.minutes+Number(row.lateMinutes||0)}),{present:0,absent:0,late:0,minutes:0});
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex flex-wrap items-end gap-3 border-b border-[#f0eaed] p-4 sm:p-5"><div className="mr-auto"><h2 className="font-bold">Bảng tổng hợp chấm công</h2><p className="mt-1 text-xs text-[#96848d]">Ngày có mặt, ngày vắng và thời gian đi trễ trong tháng</p></div><label className="grid gap-1.5 text-[11px] font-semibold text-[#806d76]">Tháng<input type="month" value={month} onChange={e=>setMonth(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] bg-white px-3 text-sm text-[#403138] outline-none focus:border-[#c77d88]"/></label><button onClick={onExport} disabled={!rows.length} className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#e9dfe4] px-3 text-xs font-semibold text-[#6f5360] hover:bg-[#fbf7f9] disabled:opacity-40"><ArrowDownToLine size={15}/> Xuất CSV</button></div>
    <div className="grid gap-px bg-[#f0eaed] sm:grid-cols-2 xl:grid-cols-4">{[["Ngày có mặt",total.present,"text-[#347958]"],["Ngày vắng",total.absent,"text-[#b65d48]"],["Lượt đi trễ",total.late,"text-[#a57118]"],["Tổng phút trễ",`${total.minutes} phút`,"text-[#871827]"]].map(([label,value,color])=><div key={String(label)} className="bg-white px-5 py-4"><p className="text-[11px] text-[#8e7a83]">{label}</p><p className={`mt-1 text-xl font-bold ${color}`}>{value}</p></div>)}</div>
    {rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[740px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">NHÂN SỰ</th><th className="px-4 py-3 text-center">CÓ MẶT</th><th className="px-4 py-3 text-center">VẮNG</th><th className="px-4 py-3 text-center">LƯỢT TRỄ</th><th className="px-4 py-3 text-right">TỔNG PHÚT TRỄ</th></tr></thead><tbody>{rows.map(row=><tr key={row.employeeId} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold text-[#3d3036]">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}{row.position?` · ${row.position}`:""}</span></span></div></td><td className="px-4 py-3.5 text-center font-semibold text-[#347958]">{row.presentDays||0}</td><td className="px-4 py-3.5 text-center font-semibold text-[#b65d48]">{row.absentDays||0}</td><td className="px-4 py-3.5 text-center font-semibold text-[#a57118]">{row.lateCount||0}</td><td className="px-4 py-3.5 text-right font-bold text-[#871827]">{row.lateMinutes||0} phút</td></tr>)}</tbody></table></div>:<EmptyState icon={CalendarCheck2} title={loading?"Đang tải báo cáo…":"Chưa có dữ liệu chấm công"} detail="Sau khi lưu bảng chấm công trong ngày, số liệu sẽ được tổng hợp tại đây."/>}
  </section>;
}

function UsersPanel({rows,currentEmail,onToggle,onRole}:{rows:CenterUser[];currentEmail:string;onToggle:(row:CenterUser)=>void;onRole:(row:CenterUser)=>void}) {
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Tài khoản được phép đăng nhập</h2><p className="mt-1 text-xs text-[#96848d]">Admin quản lý tài khoản và phân quyền. Giáo viên cần gắn với hồ sơ nhân sự.</p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} tài khoản</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3"></th><th className="px-4 py-3">QUYỀN</th><th className="px-4 py-3">TRẠNG THÁI</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName||row.email} small/><span><span className="block font-semibold">{row.fullName||row.email}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.email}{row.email===currentEmail?" · Bạn":""}{row.employeeName?` · ${row.employeeName}`:""}</span></span></div></td><td className="px-4 py-3.5"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${row.role==="admin"?"bg-[#f8e8eb] text-[#871827]":row.role==="manager"?"bg-[#eef2f7] text-[#53657c]":row.role==="cashier"?"bg-[#fff5df] text-[#9a6a13]":"bg-[#eaf5ee] text-[#347958]"}`}>{row.role==="admin"?"Admin":row.role==="manager"?"Quản lý":row.role==="cashier"?"Thu ngân":"Giáo viên"}</span></td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td><td className="px-4 py-3.5 text-right"><button disabled={row.email===currentEmail} onClick={()=>onRole(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb] disabled:cursor-not-allowed disabled:opacity-40">{row.role==="admin"?"Hạ quyền":"Cấp admin"}</button><button disabled={row.email===currentEmail} onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4] disabled:cursor-not-allowed disabled:opacity-40">{row.status==="active"?"Khóa":"Mở khóa"}</button></td></tr>)}</tbody></table></div>:<EmptyState icon={UserRound} title="Chưa có tài khoản" detail="Thêm email Google của nhân viên để cấp quyền truy cập hệ thống."/>}</section>;
}

function UserModal({onClose,onSubmit,busy,error,employees}:{onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;busy:boolean;error:string;employees:Employee[]}) {
  const input="h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
  const label="grid gap-1.5 text-xs font-semibold text-[#6c5962]";
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-labelledby="user-modal-title" className="my-4 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-[#f0e9ed] px-5 py-4 sm:px-6"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Hạnh Phúc Center</p><h2 id="user-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">Thêm tài khoản đăng nhập</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div><form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6"><label className={label}>Email Google *<input name="email" type="email" required className={input} placeholder="ten@gmail.com"/></label><label className={label}>Tên hiển thị<input name="fullName" className={input} placeholder="Tên nhân viên"/></label><label className={label}>Quyền<select name="role" defaultValue="manager" className={input}><option value="manager">Quản lý</option><option value="cashier">Thu ngân</option><option value="teacher">Giáo viên</option><option value="admin">Admin</option></select></label><label className={label}>Hồ sơ nhân sự<select name="employeeId" defaultValue="" className={input}><option value="">Chỉ cần chọn nếu là giáo viên</option>{employees.map(employee=><option key={employee.id} value={employee.id}>{employee.code} · {employee.fullName}</option>)}</select></label>{error&&<p role="alert" className="rounded-lg bg-[#fff4f4] px-3 py-2 text-xs text-[#a23848]">{error}</p>}<div className="flex justify-end gap-2 border-t border-[#f0e9ed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e8dfe3] px-4 text-sm font-semibold text-[#705763]">Hủy</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy?"Đang lưu…":"Cấp quyền"}</button></div></form></section></div>;
}

function EmployeePanel({rows,loading,onEdit,onToggle}:{rows:Employee[];loading:boolean;onEdit:(row:Employee)=>void;onToggle:(row:Employee)=>void}) {
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Danh sách nhân sự</h2><p className="mt-1 text-xs text-[#96848d]"></p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} hồ sơ</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">NHÂN SỰ</th><th className="px-4 py-3">VỊ TRÍ</th><th className="px-4 py-3">CHUYÊN MÔN</th><th className="px-4 py-3">ĐIỆN THOẠI</th><th className="px-4 py-3">TRẠNG THÁI</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}</span></span></div></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.position||"—"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.specialty||"—"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.phone||"—"}</td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td><td className="px-4 py-3.5 text-right"><button onClick={()=>onEdit(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa</button><button onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{row.status==="active"?"Tạm ngưng":"Kích hoạt"}</button></td></tr>)}</tbody></table></div>:<EmptyState icon={Users} title={loading?"Đang tải danh sách…":"Chưa có hồ sơ nhân sự"} detail="Thêm nhân viên và giáo viên để quản lý thông tin và ghi nhận chấm công."/>}</section>;
}

type WaitingAdmission = {id:number;studentName:string;studentCode:string;phone:string;courseName:string;status:string;tuitionStatus:"paid"|"unpaid"|null};

function WaitingClassPanel({classes,onRefresh}:{classes:CenterClass[];onRefresh:()=>Promise<void>}) {
  const [admissions,setAdmissions]=useState<WaitingAdmission[]>([]);
  const [selected,setSelected]=useState<Record<number,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const reload=useCallback(async()=>{
    setLoading(true);setError("");
    try { const data=await api<{admissions:WaitingAdmission[]}>("/api/admissions");setAdmissions(data.admissions.filter(row=>row.status==="waiting_class")); }
    catch(err){setError(err instanceof Error?err.message:"Không thể tải danh sách chờ xếp lớp.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{void reload();},[reload]);
  async function assign(row:WaitingAdmission){
    const classId=Number(selected[row.id]);
    if(!classId){setError("Chọn lớp học trước khi xếp lớp.");return;}
    setBusy(true);setError("");
    try { await api("/api/admissions",{method:"PATCH",body:JSON.stringify({id:row.id,action:"assign_class",classId})});setMessage(`Đã xếp ${row.studentName} vào lớp.`);await Promise.all([reload(),onRefresh()]); }
    catch(err){setError(err instanceof Error?err.message:"Không thể xếp lớp.");}
    finally{setBusy(false);}
  }
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Danh sách chờ xếp lớp</h2><p className="mt-1 text-xs text-[#96848d]"></p></div><div className="flex items-center gap-2"><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{admissions.length} học viên</span><button onClick={()=>void reload()} aria-label="Tải lại danh sách chờ xếp lớp" className="grid size-9 place-items-center rounded-lg border border-[#eadfe4] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={14}/></button></div></div>{error&&<div role="alert" className="border-b border-[#f0c6cc] bg-[#fff4f4] px-5 py-3 text-sm text-[#a23848]">{error}</div>}{message&&<div role="status" className="border-b border-[#d9eadf] bg-[#f1f8f3] px-5 py-3 text-sm text-[#347958]">{message}</div>}{admissions.length?<div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">HỌC VIÊN</th><th className="px-4 py-3">KHÓA HỌC</th><th className="px-4 py-3">HỌC PHÍ</th><th className="px-4 py-3 text-right">XẾP LỚP</th></tr></thead><tbody>{admissions.map(row=>{const matchingClasses=classes.filter(item=>item.status==="active"&&item.courseName.trim().toLowerCase()===row.courseName.trim().toLowerCase()&&item.studentCount<item.capacity);return <tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><span className="block font-semibold">{row.studentName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.studentCode} · {row.phone||"Chưa có số điện thoại"}</span></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td><td className="px-4 py-3.5"><span className="rounded-full bg-[#eaf5ee] px-2.5 py-1 text-[10px] font-semibold text-[#3b7959]">Đã thu</span></td><td className="px-4 py-3.5"><div className="flex justify-end gap-2"><select aria-label={`Chọn lớp cho ${row.studentName}`} value={selected[row.id]??""} onChange={event=>setSelected(current=>({...current,[row.id]:event.target.value}))} className="h-9 max-w-56 rounded-lg border border-[#e8dfe3] bg-white px-2 text-xs outline-none focus:border-[#c77682]"><option value="">Chọn lớp phù hợp</option>{matchingClasses.map(item=><option key={item.id} value={item.id}>{item.code} · {item.name} ({item.studentCount}/{item.capacity})</option>)}</select><button disabled={busy||!selected[row.id]} onClick={()=>void assign(row)} className="rounded-lg bg-[#871827] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Xếp lớp</button></div></td></tr>})}</tbody></table></div>:<div className="grid min-h-32 place-items-center p-6 text-center text-sm text-[#887780]">{loading?"Đang tải danh sách…":"Không có học viên đang chờ xếp lớp."}</div>}</section>;
}

function StudentPanel({rows,loading,onEdit,onToggle,readOnly=false,classes,onRefresh}:{rows:Student[];loading:boolean;onEdit:(row:Student)=>void;onToggle:(row:Student)=>void;readOnly?:boolean;classes:CenterClass[];onRefresh:()=>Promise<void>}) {
  return <div className="space-y-5">{!readOnly&&<WaitingClassPanel classes={classes} onRefresh={onRefresh}/>}<section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Danh sách học viên</h2><p className="mt-1 text-xs text-[#96848d]">{readOnly}</p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} hồ sơ</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">HỌC VIÊN</th><th className="px-4 py-3">ĐIỆN THOẠI</th><th className="px-4 py-3">PHỤ HUYNH</th><th className="px-4 py-3">LỚP ĐANG HỌC</th><th className="px-4 py-3">TRẠNG THÁI</th>{!readOnly&&<th className="px-4 py-3 text-right">THAO TÁC</th>}</tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}</span></span></div></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.phone||"—"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.guardianName||"—"}{row.guardianPhone&&<span className="mt-1 block text-[10px] text-[#9b8991]">{row.guardianPhone}</span>}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.classNames||"Chưa xếp lớp"}</td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td>{!readOnly&&<td className="px-4 py-3.5 text-right"><button onClick={()=>onEdit(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa</button><button onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{row.status==="active"?"Tạm ngưng":"Kích hoạt"}</button></td>}</tr>)}</tbody></table></div>:<EmptyState icon={GraduationCap} title={loading?"Đang tải danh sách…":"Chưa có hồ sơ học viên"} detail="Thêm học viên, ghi thông tin liên hệ và xếp vào lớp phù hợp."/>}</section></div>;
}

function ClassPanel({rows,loading,onEdit,onToggle}:{rows:CenterClass[];loading:boolean;onEdit:(row:CenterClass)=>void;onToggle:(row:CenterClass)=>void}) {
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Danh sách lớp học</h2><p className="mt-1 text-xs text-[#96848d]"></p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} lớp</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">LỚP HỌC</th><th className="px-4 py-3">KHÓA HỌC</th><th className="px-4 py-3">GIÁO VIÊN</th><th className="px-4 py-3">LỊCH HỌC</th><th className="px-4 py-3">SĨ SỐ</th><th className="px-4 py-3">TRẠNG THÁI</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><span className="block font-semibold">{row.name}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code} · {row.room||"Chưa xếp phòng"}</span></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.teacherName||"Chưa phân công"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.schedule||"—"}<span className="mt-1 block text-[10px] text-[#9b8991]">{row.startTime&&row.endTime?`${row.startTime}–${row.endTime}`:""}</span></td><td className="px-4 py-3.5 text-xs font-medium text-[#75646c]">{row.studentCount}/{row.capacity}</td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td><td className="px-4 py-3.5 text-right"><button onClick={()=>onEdit(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa</button><button onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{row.status==="active"?"Tạm ngưng":"Kích hoạt"}</button></td></tr>)}</tbody></table></div>:<EmptyState icon={BookOpen} title={loading?"Đang tải danh sách…":"Chưa có lớp học"} detail="Tạo lớp, chọn khóa học và phân công giáo viên để bắt đầu."/>}</section>;
}

function StatusPill({status}:{status:string}) {const active=status==="active";return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${active?"bg-[#eaf5ee] text-[#3b7959]":"bg-[#f2eef0] text-[#8b7b82]"}`}>{active?"Đang hoạt động":"Tạm ngưng"}</span>;}

function DataModal({type,editing,employees,classes,courses,onClose,onSubmit,busy,error}:{type:FormType;editing:Record<string,unknown>|null;employees:Employee[];classes:CenterClass[];courses:Course[];onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;busy:boolean;error:string}) {
  const title=type==="employee"?"nhân sự":type==="student"?"học viên":"lớp học";
  const row=editing??{};
  const input="h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
  const label="grid gap-1.5 text-xs font-semibold text-[#6c5962]";
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-labelledby="data-modal-title" className="my-4 w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-[#f0e9ed] px-5 py-4 sm:px-6"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Hạnh Phúc Center</p><h2 id="data-modal-title" className="mt-1 text-lg font-bold capitalize text-[#33242b]">{editing?"Cập nhật":"Thêm"} {title}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div>
  <form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">
    {type==="employee"&&<><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Họ và tên *<input name="fullName" required defaultValue={String(row.fullName??"")} className={input} placeholder="Nguyễn Văn A"/></label><label className={label}>Số điện thoại<input name="phone" defaultValue={String(row.phone??"")} className={input} placeholder="09xx xxx xxx"/></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Vị trí<input name="position" defaultValue={String(row.position??"")} className={input} placeholder="Giáo viên / Tư vấn viên"/></label><label className={label}>Chuyên môn<input name="specialty" defaultValue={String(row.specialty??"")} className={input} placeholder="Tin học, tiếng Anh…"/></label></div></>}
    {type==="student"&&<><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Họ và tên học viên *<input name="fullName" required defaultValue={String(row.fullName??"")} className={input} placeholder="Nguyễn Minh Anh"/></label><label className={label}>Số điện thoại<input name="phone" defaultValue={String(row.phone??"")} className={input} placeholder="09xx xxx xxx"/></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Tên phụ huynh/người liên hệ<input name="guardianName" defaultValue={String(row.guardianName??"")} className={input}/></label><label className={label}>Điện thoại phụ huynh<input name="guardianPhone" defaultValue={String(row.guardianPhone??"")} className={input}/></label></div><label className={label}>Xếp vào lớp<select name="classId" defaultValue={String(row.classId??"")} className={input}><option value="">Chưa xếp lớp</option>{classes.filter(c=>c.status==="active").map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label><label className={label}>Ghi chú<textarea name="note" rows={2} defaultValue={String(row.note??"")} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm outline-none focus:border-[#c77682]" placeholder="Thông tin cần lưu ý…"/></label></>}
    {type==="class"&&<><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Tên lớp *<input name="name" required defaultValue={String(row.name??"")} className={input} placeholder="Tin học nền tảng K01"/></label><label className={label}>Khóa học *<select name="courseName" required defaultValue={String(row.courseName??"")} className={input}><option value="" disabled>Chọn khóa học</option>{Boolean(row.courseName)&&!courses.some(course=>course.name===row.courseName)&&<option value={String(row.courseName)}>{String(row.courseName)}</option>}{courses.filter(course=>course.status==="active").map(course=><option key={course.id} value={course.name}>{course.name}</option>)}</select></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Giáo viên<select name="teacherId" defaultValue={String(row.teacherId??"")} className={input}><option value="">Chưa phân công</option>{employees.filter(e=>e.status==="active").map(e=><option key={e.id} value={e.id}>{e.fullName}</option>)}</select></label><label className={label}>Phòng học<input name="room" defaultValue={String(row.room??"")} className={input} placeholder="Phòng A01"/></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Lịch học<input name="schedule" defaultValue={String(row.schedule??"")} className={input} placeholder="Thứ 2, 4, 6"/></label><label className={label}>Sĩ số tối đa<input name="capacity" type="number" min="1" defaultValue={String(row.capacity??15)} className={input}/></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Giờ bắt đầu<input name="startTime" type="time" defaultValue={String(row.startTime??"")} className={input}/></label><label className={label}>Giờ kết thúc<input name="endTime" type="time" defaultValue={String(row.endTime??"")} className={input}/></label></div></>}
    {editing&&<label className="flex items-center gap-2 text-xs font-medium text-[#6e5b64]"><input type="checkbox" name="status" value="inactive" defaultChecked={row.status==="inactive"} onChange={e=>{const hidden=e.currentTarget.form?.querySelector<HTMLInputElement>('input[name="status"][type="hidden"]');if(hidden)hidden.value=e.currentTarget.checked?"inactive":"active";}}/>Tạm ngưng {title}</label>}
    {editing&&<input type="hidden" name="status" value={String(row.status??"active")}/>}
    {error&&<p className="rounded-lg bg-[#fff3f3] px-3 py-2 text-xs text-[#a33c4c]">{error}</p>}
    <div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d] hover:bg-[#fbf8f9]">Hủy</button><button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white hover:bg-[#6b111e] disabled:opacity-60"><Check size={14}/>{busy?"Đang lưu…":editing?"Lưu thay đổi":"Lưu thông tin"}</button></div>
  </form></section></div>;
}
