"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine, ArrowLeft, BookOpen, Check, ChevronDown, Clock3,
  GraduationCap, LayoutDashboard, LogOut, Menu, Plus, Search, Users,
  UserRound, UserRoundCheck, UserCog, X, AlertCircle, CalendarCheck2, RefreshCw,
  ClipboardList, BookPlus, ChartNoAxesCombined, CalendarClock, Shield, Package,
} from "lucide-react";
import TuitionPanel from "@/components/tuition-panel";
import CoursePanel from "@/components/course-panel";
import ReceptionPanel from "@/components/reception-panel";
import { ClassProgramPanel } from "@/components/class-program-panel";
import BooksPanel from "@/components/books-panel";
import SuppliesPanel from "@/components/supplies-panel";
import RevenuePanel from "@/components/revenue-panel";
import WorkSchedulePanel, { WorkTypesPanel } from "@/components/work-schedule-panel";
import ClassRollPanel from "@/components/class-roll-panel";
import { defaultRolePermissions, permissionGroups, roleNames, type PermissionKey } from "@/lib/permissions";

type Screen = "Tổng quan"|"Chấm công"|"Nhân sự"|"Học viên"|"Lớp học"|"Khóa học"|"Người dùng"|"Phân quyền"|"Học phí"|"Tiếp nhận"|"Khung chương trình"|"Sĩ số"|"Danh mục sách"|"Nhập sách"|"Bán sách"|"Danh mục văn phòng phẩm"|"Nhập văn phòng phẩm"|"Xuất văn phòng phẩm"|"Doanh thu"|"Lịch làm việc"|"Loại công việc";
type CenterRole = string;
type RolePermission = { role:CenterRole; name:string; permissions:PermissionKey[] };
type Employee = { id:number; code:string; fullName:string; phone:string; position:string; specialty:string; status:string };
type CenterUser = { id:number; email:string; fullName:string; role:CenterRole; employeeId:number|null; employeeName?:string|null; status:"active"|"inactive"; createdAt:string };
type Student = { id:number; code:string; fullName:string; phone:string; guardianName:string; guardianPhone:string; classNames:string|null; classId:number|null; note:string; status:string };
type Course = { id:number; name:string; category:string; durationMonths:number; lessonCount:number; tuition:number; status:string };
type CenterClass = { id:number; code:string; name:string; courseName:string; teacherId:number|null; teacherName:string|null; careEmployeeId:number|null; careEmployeeName?:string|null; room:string; schedule:string; startDate?:string|null; startTime:string; endTime:string; capacity:number; studentCount:number; status:string };
type AttendanceEntry = { employeeId:number; code:string; fullName:string; position:string; status:"present"|"absent"|null; lateMinutes:number|null; note:string|null; recordedByName?:string|null; scheduledStart?:string|null; scheduledEnd?:string|null; scheduledTypes?:string|null };
type Summary = { students:number; employees:number; classes:number; present:number; absent:number; lateMinutes:number };
type FormType = "employee"|"student"|"class";
const classWeekdays=[{value:"1",label:"Thứ 2"},{value:"2",label:"Thứ 3"},{value:"3",label:"Thứ 4"},{value:"4",label:"Thứ 5"},{value:"5",label:"Thứ 6"},{value:"6",label:"Thứ 7"},{value:"7",label:"Chủ nhật"}];

type NavGroup = "Tổng quan"|"Học viên"|"Lớp học"|"Nhân sự"|"Sách"|"Văn phòng phẩm"|"Báo cáo"|"Quản trị";
const navGroups: NavGroup[] = ["Tổng quan","Học viên","Lớp học","Nhân sự","Sách","Văn phòng phẩm","Báo cáo","Quản trị"];
const navItems: {label:Screen; icon:typeof LayoutDashboard; hint:string; group:NavGroup; adminOnly?:boolean}[] = [
  {label:"Tổng quan",icon:LayoutDashboard,hint:"Số liệu trong ngày",group:"Tổng quan"},
  {label:"Tiếp nhận",icon:GraduationCap,hint:"Ghi nhận học viên mới",group:"Học viên"},
  {label:"Học viên",icon:Users,hint:"Hồ sơ và lớp đang học",group:"Học viên"},
  {label:"Học phí",icon:BookOpen,hint:"Lập phiếu và thu học phí",group:"Học viên"},
  {label:"Khóa học",icon:BookOpen,hint:"Tên khóa và mức học phí",group:"Lớp học"},
  {label:"Lớp học",icon:BookOpen,hint:"Sĩ số, lịch và giáo viên",group:"Lớp học"},
  {label:"Sĩ số",icon:UserRoundCheck,hint:"Điểm danh học viên theo ngày",group:"Lớp học"},
  {label:"Khung chương trình",icon:ClipboardList,hint:"Nội dung từng buổi học",group:"Lớp học"},
  {label:"Nhân sự",icon:UserRound,hint:"Giáo viên và nhân viên",group:"Nhân sự"},
  {label:"Lịch làm việc",icon:CalendarClock,hint:"Phân công ca trong tuần",group:"Nhân sự"},
  {label:"Loại công việc",icon:ClipboardList,hint:"Danh mục loại phân công",group:"Nhân sự"},
  {label:"Chấm công",icon:CalendarCheck2,hint:"Điểm danh theo lịch làm",group:"Nhân sự"},
  {label:"Danh mục sách",icon:BookPlus,hint:"Mã, tên và nhà xuất bản",group:"Sách"},
  {label:"Nhập sách",icon:BookPlus,hint:"Nhập kho theo ngày",group:"Sách"},
  {label:"Bán sách",icon:BookPlus,hint:"Bán cho học viên",group:"Sách"},
  {label:"Danh mục văn phòng phẩm",icon:Package,hint:"Mã, tên và đơn vị tính",group:"Văn phòng phẩm"},
  {label:"Nhập văn phòng phẩm",icon:Package,hint:"Nhập kho theo ngày",group:"Văn phòng phẩm"},
  {label:"Xuất văn phòng phẩm",icon:Package,hint:"Xuất dùng nội bộ",group:"Văn phòng phẩm"},
  {label:"Doanh thu",icon:ChartNoAxesCombined,hint:"Học phí, sách và theo ngày",group:"Báo cáo"},
  {label:"Người dùng",icon:UserCog,hint:"Tài khoản đăng nhập",group:"Quản trị",adminOnly:true},
  {label:"Phân quyền",icon:Shield,hint:"Quyền theo từng vai trò",group:"Quản trị",adminOnly:true},
];
const screenPermission:Record<Screen,PermissionKey> = {"Tổng quan":"dashboard.view","Tiếp nhận":"reception.view","Học viên":"students.view","Lớp học":"classes.view","Khóa học":"courses.view","Người dùng":"users.manage","Phân quyền":"users.manage","Học phí":"tuition.view","Khung chương trình":"program.view","Sĩ số":"program.view","Danh mục sách":"books.view","Nhập sách":"books.view","Bán sách":"books.view","Danh mục văn phòng phẩm":"supplies.view","Nhập văn phòng phẩm":"supplies.receive","Xuất văn phòng phẩm":"supplies.issue","Doanh thu":"revenue.view","Chấm công":"attendance.view","Nhân sự":"employees.view","Lịch làm việc":"work_schedule.view","Loại công việc":"work_types.manage"};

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

export default function CenterApp({userName,userEmail,role,permissions,signOutHref}:{userName:string;userEmail:string;role:CenterRole;permissions:PermissionKey[];signOutHref:string}) {
  const logoUrl=typeof window === "undefined" ? "/logo-mark.png" : (window as Window & {HP_CENTER_CONFIG?:{logoUrl?:string}}).HP_CENTER_CONFIG?.logoUrl ?? "/logo-mark.png";
  const isAdmin=role==="admin";
  const isTeacher=role==="teacher";
  const isCashier=role==="cashier";
  const [screen,setScreen] = useState<Screen>(()=>{const preferred:Screen=isTeacher?"Học viên":isCashier?"Học phí":"Tổng quan";return permissions.includes(screenPermission[preferred])?preferred:navItems.find(item=>!item.adminOnly&&permissions.includes(screenPermission[item.label]))?.label??"Tổng quan";});
  const [selectedClassId,setSelectedClassId] = useState<number|null>(null);
  const [mobileNav,setMobileNav] = useState(false);
  const [summary,setSummary] = useState<Summary>({students:0,employees:0,classes:0,present:0,absent:0,lateMinutes:0});
  const [recentStudents,setRecentStudents] = useState<Student[]>([]);
  const [activeClasses,setActiveClasses] = useState<CenterClass[]>([]);
  const [employees,setEmployees] = useState<Employee[]>([]);
  const [centerUsers,setCenterUsers] = useState<CenterUser[]>([]);
  const [rolePermissions,setRolePermissions] = useState<RolePermission[]>([]);
  const [students,setStudents] = useState<Student[]>([]);
  const [courses,setCourses] = useState<Course[]>([]);
  const [classes,setClasses] = useState<CenterClass[]>([]);
  const [attendance,setAttendance] = useState<AttendanceEntry[]>([]);
  const [attendanceDate,setAttendanceDate] = useState(localToday());
  const [attendanceApproval,setAttendanceApproval] = useState<{approved:boolean;approvedByName:string}>({approved:false,approvedByName:""});
  const [shift,setShift] = useState("Ca chính");
  const [reportMonth,setReportMonth] = useState(localToday().slice(0,7));
  const [report,setReport] = useState<Array<{employeeId:number;code:string;fullName:string;position:string;presentDays:number;absentDays:number;lateCount:number;lateMinutes:number;consultingHours:number;assistantHours:number;leadTeacherHours:number;workedHours:number}>>([]);
  const [attendanceTab,setAttendanceTab] = useState<"day"|"month">("day");
  const [search,setSearch] = useState("");
  const [formType,setFormType] = useState<FormType|null>(null);
  const [editing,setEditing] = useState<Record<string,unknown>|null>(null);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [userModalOpen,setUserModalOpen] = useState(false);
  const [editingUser,setEditingUser] = useState<CenterUser|null>(null);
  function goTo(target:Screen){if(!permissions.includes(screenPermission[target])){setError("Vai trò của bạn chưa được cấp quyền cho chức năng này.");return;}setSelectedClassId(null);setScreen(target);}

  const loadDashboard = useCallback(async()=>{
    try {
      const data = await api<{summary:Summary;recentStudents:Student[];activeClasses:CenterClass[]}>("/api/dashboard");
      setSummary(data.summary); setRecentStudents(data.recentStudents); setActiveClasses(data.activeClasses);
    } catch (err) { setError(err instanceof Error?err.message:"Không thể tải tổng quan."); }
  },[]);
  const loadEmployees = useCallback(async()=>{const data=await api<{employees:Employee[]}>('/api/employees');setEmployees(data.employees);},[]);
  const loadUsers = useCallback(async()=>{const data=await api<{users:CenterUser[]}>('/api/users');setCenterUsers(data.users);},[]);
  const loadRolePermissions = useCallback(async()=>{const data=await api<{roles:RolePermission[]}>('/api/permissions');setRolePermissions(data.roles);},[]);
  const loadStudents = useCallback(async()=>{const data=await api<{students:Student[]}>('/api/students');setStudents(data.students);},[]);
  const loadCourses = useCallback(async()=>{const data=await api<{courses:Course[]}>('/api/courses');setCourses(data.courses);},[]);
  const loadClasses = useCallback(async()=>{const data=await api<{classes:CenterClass[]}>('/api/classes');setClasses(data.classes);},[]);
  const loadAttendance = useCallback(async()=>{
    const data=await api<{entries:AttendanceEntry[];approved?:boolean;approvedByName?:string}>(`/api/attendance?date=${encodeURIComponent(attendanceDate)}&shift=${encodeURIComponent(shift)}`);
    setAttendance(data.entries.map(row=>({...row,lateMinutes:row.lateMinutes??0,note:row.note??""})));
    setAttendanceApproval({approved:Boolean(data.approved),approvedByName:data.approvedByName||""});
  },[attendanceDate,shift]);
  const loadReport = useCallback(async()=>{
    const data=await api<{employees:typeof report}>(`/api/attendance/report?month=${encodeURIComponent(reportMonth)}`);
    setReport(data.employees);
  },[reportMonth]);

  useEffect(()=>{if(permissions.includes("dashboard.view"))void loadDashboard();},[loadDashboard,permissions]);
  useEffect(()=>{
    let active=true;
    setLoading(true); setError("");
    const run=async()=>{
      try {
        if(screen==="Nhân sự") await loadEmployees();
        if(screen==="Học viên") {await Promise.all([loadStudents(),loadClasses()]);}
        if(screen==="Lớp học") {await Promise.all([loadClasses(),...(isTeacher?[]:[loadEmployees(),loadCourses()])]);}
        if(screen==="Khóa học") await loadCourses();
        if(screen==="Người dùng"&&isAdmin) await Promise.all([loadUsers(),loadEmployees(),loadRolePermissions()]);
        if(screen==="Phân quyền"&&isAdmin) await loadRolePermissions();
        if(screen==="Chấm công") {
          if(attendanceTab==="day") await loadAttendance();
          else await loadReport();
        }
      } catch(err) { if(active) setError(err instanceof Error?err.message:"Không thể tải dữ liệu."); }
      finally { if(active) setLoading(false); }
    };
    void run(); return ()=>{active=false;};
  },[screen,attendanceTab,loadEmployees,loadStudents,loadCourses,loadClasses,loadAttendance,loadReport,loadUsers,loadRolePermissions,isAdmin,isTeacher]);
  useEffect(()=>{if(message){const id=setTimeout(()=>setMessage(""),3200);return()=>clearTimeout(id);}},[message]);

  const filteredEmployees=useMemo(()=>employees.filter(x=>`${x.code} ${x.fullName} ${x.phone} ${x.position} ${x.specialty}`.toLowerCase().includes(search.toLowerCase())),[employees,search]);
  const filteredStudents=useMemo(()=>students.filter(x=>`${x.code} ${x.fullName} ${x.phone} ${x.guardianName} ${x.classNames??""}`.toLowerCase().includes(search.toLowerCase())),[students,search]);
  const filteredClasses=useMemo(()=>classes.filter(x=>`${x.code} ${x.name} ${x.courseName} ${x.teacherName??""} ${x.room}`.toLowerCase().includes(search.toLowerCase())),[classes,search]);
  const selectedClass=classes.find(row=>row.id===selectedClassId);
  const presentCount=attendance.filter(x=>x.status==="present").length;
  const absentCount=attendance.filter(x=>x.status==="absent").length;
  const lateCount=attendance.filter(x=>x.status==="present"&&Number(x.lateMinutes)>0).length;
  const lateTotal=attendance.reduce((sum,x)=>sum+(x.status==="present"?Number(x.lateMinutes)||0:0),0);

  function openForm(type:FormType,row?:Record<string,unknown>) { setFormType(type);setEditing(row??null);setError("");if(type==="student")void loadClasses();if(type==="class"){void loadEmployees();void loadCourses();} }
  function closeForm(){setFormType(null);setEditing(null);}
  async function saveForm(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(!formType)return; setBusy(true);setError("");
    const data=new FormData(event.currentTarget); const value=Object.fromEntries(data.entries());
    const payload={...value, id:editing?.id, ...(formType==="class"?{scheduleDays:data.getAll("scheduleDays").map(String),sessionCount:Number(value.sessionCount)}:{}), ...(value.teacherId?{teacherId:Number(value.teacherId)}:{}), ...(value.careEmployeeId?{careEmployeeId:Number(value.careEmployeeId)}:{}), ...(value.classId?{classId:Number(value.classId)}:{}), ...(value.capacity?{capacity:Number(value.capacity)}:{})};
    const endpoint=formType==="employee"?"/api/employees":formType==="student"?"/api/students":"/api/classes";
    try {
      const result=await api<{sessions?:number}>(endpoint,{method:editing?"PATCH":"POST",body:JSON.stringify(payload)});
      closeForm();setMessage(editing?"Đã cập nhật thông tin.":formType==="class"?`Đã tạo lớp và tự sinh ${result.sessions??payload.sessionCount} buổi học.`:"Đã thêm dữ liệu mới.");
      if(formType==="employee")await loadEmployees(); if(formType==="student")await loadStudents();if(formType==="class")await loadClasses();await loadDashboard();
    } catch(err){setError(err instanceof Error?err.message:"Không thể lưu dữ liệu.");}
    finally{setBusy(false);}
  }
  async function createCenterUser(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");
    const value=Object.fromEntries(new FormData(event.currentTarget).entries());
    try{await api("/api/users",{method:editingUser?"PATCH":"POST",body:JSON.stringify(editingUser?{id:editingUser.id,...value}:value)});setUserModalOpen(false);setEditingUser(null);setMessage(editingUser?"Đã cập nhật hồ sơ user.":"Đã cấp quyền đăng nhập cho tài khoản.");await loadUsers();}
    catch(err){setError(err instanceof Error?err.message:"Không thể tạo tài khoản.");}
    finally{setBusy(false);}
  }
  async function updateCenterUser(row:CenterUser,patch:Partial<CenterUser>) {
    try{await api("/api/users",{method:"PATCH",body:JSON.stringify({id:row.id,...patch})});setMessage("Đã cập nhật thông tin user.");await loadUsers();}
    catch(err){setError(err instanceof Error?err.message:"Không thể cập nhật tài khoản.");}
  }
  async function createRole(name:string) {
    setBusy(true);setError("");
    try{await api("/api/permissions",{method:"POST",body:JSON.stringify({action:"create",name})});setMessage("Đã thêm vai trò "+name+".");await loadRolePermissions();}
    catch(err){setError(err instanceof Error?err.message:"Không thể thêm vai trò.");}
    finally{setBusy(false);}
  }
  async function saveRolePermissions(role:CenterRole,next:PermissionKey[]) {
    setBusy(true);setError("");
    try{await api("/api/permissions",{method:"POST",body:JSON.stringify({role,permissions:next})});setMessage("Đã lưu quyền cho vai trò "+(roleNames[role as keyof typeof roleNames]??role)+".");await loadRolePermissions();}
    catch(err){setError(err instanceof Error?err.message:"Không thể lưu phân quyền.");}
    finally{setBusy(false);}
  }
  async function toggleStatus(type:"employee"|"student"|"class",row:Record<string,unknown>) {
    const endpoint=type==="employee"?"/api/employees":type==="student"?"/api/students":"/api/classes";
    const payload={...row,status:row.status==="active"?"inactive":"active"};
    try{await api(endpoint,{method:"PATCH",body:JSON.stringify(payload)});setMessage(row.status==="active"?"Đã chuyển sang trạng thái tạm ngưng.":"Đã kích hoạt lại.");if(type==="employee")await loadEmployees();if(type==="student")await loadStudents();if(type==="class")await loadClasses();await loadDashboard();}
    catch(err){setError(err instanceof Error?err.message:"Không thể cập nhật trạng thái.");}
  }
  async function deleteStudent(row:Student) {
    if(!window.confirm(`X\u00f3a h\u1ecdc vi\u00ean ${row.fullName} (${row.code})? Thao t\u00e1c n\u00e0y kh\u00f4ng th\u1ec3 ho\u00e0n t\u00e1c.`))return;
    setError("");
    try{await api("/api/students",{method:"DELETE",body:JSON.stringify({id:row.id})});setMessage(`\u0110\u00e3 x\u00f3a h\u1ecdc vi\u00ean ${row.fullName}.`);await Promise.all([loadStudents(),loadClasses(),loadDashboard()]);}
    catch(err){setError(err instanceof Error?err.message:"Kh\u00f4ng th\u1ec3 x\u00f3a h\u1ecdc vi\u00ean.");}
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
  async function approveAttendance() {
    const month=attendanceDate.slice(0,7);
    if(!window.confirm(`Duyệt chấm công tháng ${month.slice(5)}/${month.slice(0,4)}? Mọi ngày trong tháng sẽ không sửa được.`))return;
    setBusy(true);setError("");
    try{await api("/api/attendance",{method:"POST",body:JSON.stringify({action:"approve",month})});setMessage("Đã duyệt chấm công tháng.");await loadAttendance();}
    catch(err){setError(err instanceof Error?err.message:"Không thể duyệt chấm công.");}
    finally{setBusy(false);}
  }
  function exportReport(){
    const rows=[["Mã nhân sự","Họ tên","Vị trí","Ngày có mặt","Ngày vắng","Số lần trễ","Tổng phút trễ","Giờ tư vấn","Giờ trợ giảng","Giờ dạy chính","Tổng giờ"],...report.map(x=>[x.code,x.fullName,x.position,x.presentDays,x.absentDays,x.lateCount,x.lateMinutes,x.consultingHours,x.assistantHours,x.leadTeacherHours,x.workedHours])];
    const csv="\uFEFF"+rows.map(row=>row.map(cell=>`"${String(cell??"").replaceAll('"','""')}"`).join(",")).join("\r\n");
    const link=document.createElement("a");link.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));link.download=`bang-cong-${reportMonth}.csv`;link.click();URL.revokeObjectURL(link.href);
  }

  const addLabel=screen==="Người dùng"&&isAdmin?"Thêm tài khoản":screen==="Nhân sự"&&permissions.includes("employees.manage")?"Thêm nhân sự":screen==="Học viên"&&permissions.includes("students.manage")?"Thêm học viên":screen==="Lớp học"&&selectedClassId===null&&permissions.includes("classes.manage")?"Tạo lớp học":"";
  const visibleNavItems=navItems.filter(item=>item.adminOnly?isAdmin:permissions.includes(screenPermission[item.label]));

  return <main className="min-h-screen bg-[#f4f2f3] text-[#2a2025]">
    {mobileNav&&<button aria-label="Đóng menu" className="fixed inset-0 z-30 bg-black/30 lg:hidden" onClick={()=>setMobileNav(false)}/>}
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-[232px] flex-col overflow-hidden border-r border-[#eadfe3] bg-white text-[#3d3036] transition-transform duration-200 ${mobileNav?"translate-x-0":"-translate-x-full lg:translate-x-0"}`}>
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-[#f0e8eb] px-4">
        <div className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-[#f8e8eb]"><img src={logoUrl} alt="" width={28} height={28} className="size-6 object-contain"/></div>
        <div className="min-w-0"><p className="truncate text-sm font-bold leading-tight">Hạnh Phúc</p><p className="truncate text-[10px] text-[#9a8490]">Quản lý trung tâm</p></div>
        <button className="ml-auto rounded-md p-1.5 text-[#8d7780] hover:bg-[#f7f1f3] lg:hidden" aria-label="Đóng menu" onClick={()=>setMobileNav(false)}><X size={16}/></button>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3" aria-label="Điều hướng chính">
        {navGroups.map(group=>{
          const items=visibleNavItems.filter(item=>item.group===group);
          if(!items.length) return null;
          return <div key={group} className="mb-3">
            {group!=="Tổng quan"&&<p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[#b09aa3]">{group}</p>}
            <div className="space-y-px">
              {items.map(item=>{const Icon=item.icon;const active=screen===item.label;return <button key={item.label} onClick={()=>{setSelectedClassId(null);setScreen(item.label);setSearch("");setMobileNav(false);setError("");}} className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] ${active?"bg-[#f8e8eb] font-semibold text-[#871827]":"text-[#5c4b53] hover:bg-[#f7f3f4]"}`}><Icon size={15} className="shrink-0"/><span className="min-w-0 flex-1 truncate">{item.label}</span>{item.label==="Chấm công"&&summary.absent>0&&!isTeacher&&!isCashier&&<span className="rounded-full bg-[#e6b548] px-1.5 text-[10px] font-bold text-[#573b06]">{summary.absent}</span>}</button>;})}
            </div>
          </div>;
        })}
      </nav>
    </aside>

    <section className="min-h-screen lg:ml-[232px]">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[#eadfe3] bg-white px-4 sm:px-6">
        <button className="grid size-8 place-items-center rounded-md border border-[#eadfe3] text-[#765b68] lg:hidden" onClick={()=>setMobileNav(true)} aria-label="Mở menu"><Menu size={16}/></button>
        <div className="min-w-0"><h1 className="truncate text-base font-bold text-[#2d2026]">{screen==="Lớp học"&&selectedClassId!==null?"Chi tiết lớp học":screen}</h1><p className="truncate text-[11px] text-[#8d7780]">{screen==="Lớp học"&&selectedClassId!==null?"Lịch học và đánh giá theo từng buổi":navItems.find(x=>x.label===screen)?.hint}</p></div>
        <div className="relative ml-auto hidden w-full max-w-xs md:block"><Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#a68e98]" size={14}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Tìm tên, mã, lớp" className="h-8 w-full rounded-md border border-[#eadfe3] bg-[#faf8f9] pl-8 pr-2 text-sm outline-none focus:border-[#c77d88] focus:bg-white"/></div>
        {addLabel&&<button onClick={()=>screen==="Người dùng"?setUserModalOpen(true):openForm(screen==="Nhân sự"?"employee":screen==="Học viên"?"student":"class")} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#871827] px-3 text-xs font-semibold text-white hover:bg-[#6b111e]"><Plus size={14}/>{addLabel}</button>}
        <div className="flex items-center gap-2 border-l border-[#eadfe3] pl-3"><span className="hidden text-right sm:block"><span className="block text-xs font-semibold leading-tight">{userName}</span><span className="block text-[10px] text-[#9a8490]">{roleNames[role as keyof typeof roleNames]??role}</span></span><Avatar name={userName} small/><a href={signOutHref} target="_top" title="Đăng xuất" aria-label="Đăng xuất" className="grid size-8 place-items-center rounded-md text-[#765b68] hover:bg-[#f7f1f3]"><LogOut size={15}/></a></div>
      </header>
      <div className="mx-auto max-w-[1440px] p-4 sm:p-5">
        {error&&<div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-[#f0c6cc] bg-[#fff4f4] px-3 py-2 text-sm text-[#a23848]"><AlertCircle size={16} className="mt-0.5 shrink-0"/><span>{error}</span><button className="ml-auto" aria-label="Đóng thông báo lỗi" onClick={()=>setError("")}><X size={15}/></button></div>}
        {screen==="Tổng quan"&&<Dashboard summary={summary} recentStudents={recentStudents} classes={activeClasses} today={localToday()} onGo={goTo} loading={loading} onRefresh={()=>void loadDashboard()}/>}
        {screen==="Chấm công"&&<section>
          <div className="mb-5 flex flex-wrap gap-2"><button onClick={()=>setAttendanceTab("day")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${attendanceTab==="day"?"bg-[#871827] text-white shadow":"border border-[#eadfe4] bg-white text-[#705763] hover:bg-[#fbf7f9]"}`}>Chấm công trong ngày</button>{permissions.includes("attendance.report")&&<button onClick={()=>setAttendanceTab("month")} className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${attendanceTab==="month"?"bg-[#871827] text-white shadow":"border border-[#eadfe4] bg-white text-[#705763] hover:bg-[#fbf7f9]"}`}>Tổng hợp tháng</button>}</div>
          {attendanceTab==="day"?<AttendancePanel date={attendanceDate} setDate={setAttendanceDate} shift={shift} setShift={setShift} entries={attendance} updateEntry={updateAttendance} present={presentCount} absent={absentCount} lateCount={lateCount} lateTotal={lateTotal} onSave={saveAttendance} onApprove={approveAttendance} canApprove={(isAdmin||role==="manager")&&!attendanceApproval.approved&&attendanceDate.slice(0,7)<=localToday().slice(0,7)} approved={attendanceApproval.approved} approvedByName={attendanceApproval.approvedByName} busy={busy} loading={loading} onReload={()=>void loadAttendance()} readOnly={isTeacher} future={attendanceDate>localToday()} editable={permissions.includes("attendance.manage")&&attendanceDate<=localToday()&&!attendanceApproval.approved}/>:<ReportPanel month={reportMonth} setMonth={setReportMonth} rows={report} onExport={exportReport} loading={loading}/>}
        </section>}
        {screen==="Nhân sự"&&<EmployeePanel rows={filteredEmployees} loading={loading} readOnly={!permissions.includes("employees.manage")} onEdit={row=>openForm("employee",row as unknown as Record<string,unknown>)} onToggle={row=>void toggleStatus("employee",row as unknown as Record<string,unknown>)}/>}
        {screen==="Học viên"&&<StudentPanel rows={filteredStudents} loading={loading} readOnly={!permissions.includes("students.manage")} canDelete={isAdmin} canManageReception={permissions.includes("reception.manage")} classes={classes} onRefresh={async()=>{await Promise.all([loadStudents(),loadClasses()]);}} onEdit={row=>openForm("student",row as unknown as Record<string,unknown>)} onToggle={row=>void toggleStatus("student",row as unknown as Record<string,unknown>)} onDelete={row=>void deleteStudent(row)}/>}
        {screen==="Lớp học"&&(selectedClassId===null?<ClassPanel rows={filteredClasses} loading={loading} readOnly={!permissions.includes("classes.manage")} onSelect={row=>setSelectedClassId(row.id)} onEdit={row=>openForm("class",row as unknown as Record<string,unknown>)} onToggle={row=>void toggleStatus("class",row as unknown as Record<string,unknown>)}/>:<div className="space-y-5"><section className="rounded-2xl border border-[#eee7ea] bg-white p-5"><button onClick={()=>setSelectedClassId(null)} className="mb-4 inline-flex items-center gap-2 rounded-lg border border-[#eee5e9] px-3 py-2 text-xs font-semibold text-[#765b68] hover:bg-[#fbf7f9]"><ArrowLeft size={15}/>Quay lại danh sách lớp</button><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-bold text-[#30232a]">{selectedClass?.name??"Lớp học"}</h2><p className="mt-1 text-sm text-[#887780]">{selectedClass?.code} · {selectedClass?.courseName}</p></div><StatusPill status={selectedClass?.status??"inactive"}/></div><div className="mt-5 grid gap-3 border-t border-[#f0eaed] pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4"><p><span className="block text-xs text-[#96848d]">Giáo viên</span><strong>{selectedClass?.teacherName||"Chưa phân công"}</strong></p><p><span className="block text-xs text-[#96848d]">Lịch học</span><strong>{selectedClass?.schedule||"Chưa có lịch"}</strong></p><p><span className="block text-xs text-[#96848d]">Giờ học</span><strong>{selectedClass?.startTime&&selectedClass?.endTime?`${selectedClass.startTime.slice(0,5)}–${selectedClass.endTime.slice(0,5)}`:"Chưa có giờ"}</strong></p><p><span className="block text-xs text-[#96848d]">Phòng · Sĩ số</span><strong>{selectedClass?.room||"Chưa xếp phòng"} · {selectedClass?.studentCount??0}/{selectedClass?.capacity??0}</strong></p></div></section>{permissions.includes("program.view")?<ClassProgramPanel key={selectedClassId} mode="review" canManage={permissions.includes("program.manage")} fixedClassId={selectedClassId}/>:<p className="rounded-xl border border-[#eee7ea] bg-white p-5 text-sm text-[#887780]">Tài khoản chưa được cấp quyền xem lịch và đánh giá chương trình của lớp.</p>}</div>)}
        {screen==="Khung chương trình"&&<ClassProgramPanel mode="manage" canManage={permissions.includes("program.manage")}/>}
        {screen==="Sĩ số"&&<ClassRollPanel canManage={permissions.includes("program.manage")}/>}
        {screen==="Lịch làm việc"&&<WorkSchedulePanel role={role} permissions={permissions}/>}
        {screen==="Loại công việc"&&<WorkTypesPanel/>}
        {screen==="Khóa học"&&<CoursePanel canManage={permissions.includes("courses.manage")}/>}
        {screen==="Người dùng"&&isAdmin&&<UsersPanel rows={centerUsers} roles={rolePermissions} currentEmail={userEmail} onEdit={row=>{setEditingUser(row);setError("");setUserModalOpen(true)}} onToggle={row=>void updateCenterUser(row,{status:row.status==="active"?"inactive":"active"})} onRole={(row,nextRole)=>void updateCenterUser(row,{role:nextRole})}/>}
        {screen==="Phân quyền"&&isAdmin&&<RolePermissionsPanel roles={rolePermissions} busy={busy} onSave={saveRolePermissions} onCreate={createRole}/>}
        {screen==="Học phí"&&<TuitionPanel userName={userName} canUndoPaid={isAdmin||role==="manager"} canManage={permissions.includes("tuition.manage")} canDelete={isAdmin}/>}
        {screen==="Tiếp nhận"&&<ReceptionPanel onOpenTuition={()=>goTo("Học phí")}/>}
        {screen==="Danh mục sách"&&<BooksPanel mode="catalog" canManage={permissions.includes("books.manage")} canSell={false}/>}
        {screen==="Nhập sách"&&<BooksPanel mode="receive" canManage={permissions.includes("books.manage")} canSell={false}/>}
        {screen==="Bán sách"&&<BooksPanel mode="sell" canManage={false} canSell={permissions.includes("books.sell")} canDelete={isAdmin} userName={userName}/>}
        {screen==="Danh mục văn phòng phẩm"&&<SuppliesPanel mode="catalog" canManage={permissions.includes("supplies.manage")}/>}
        {screen==="Nhập văn phòng phẩm"&&<SuppliesPanel mode="receive" canManage={permissions.includes("supplies.receive")}/>}
        {screen==="Xuất văn phòng phẩm"&&<SuppliesPanel mode="issue" canManage={permissions.includes("supplies.issue")}/>}
        {screen==="Doanh thu"&&<RevenuePanel/>}
      </div>
    </section>
    {formType&&<DataModal type={formType} editing={editing} employees={employees} classes={classes} courses={courses} onClose={closeForm} onSubmit={saveForm} busy={busy} error={error}/>}
    {userModalOpen&&<UserModal roles={rolePermissions} user={editingUser} onClose={()=>{setUserModalOpen(false);setEditingUser(null)}} onSubmit={createCenterUser} busy={busy} error={error} employees={employees}/>}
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

function AttendancePanel({date,setDate,shift,setShift,entries,updateEntry,present,absent,lateCount,lateTotal,onSave,onApprove,canApprove=false,approved=false,approvedByName="",busy,loading,onReload,readOnly=false,editable=true,future=false}:{date:string;setDate:(value:string)=>void;shift:string;setShift:(value:string)=>void;entries:AttendanceEntry[];updateEntry:(id:number,patch:Partial<AttendanceEntry>)=>void;present:number;absent:number;lateCount:number;lateTotal:number;onSave:()=>void;onApprove?:()=>void;canApprove?:boolean;approved?:boolean;approvedByName?:string;busy:boolean;loading:boolean;onReload:()=>void;readOnly?:boolean;editable?:boolean;future?:boolean}) {
  const marked=entries.filter(x=>x.status).length;
  const scheduleMode=shift==="Theo lịch phân công";
  const lateFromSchedule=(start:string|null|undefined)=>{if(!start)return 0;const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Ho_Chi_Minh",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());const value=(key:string)=>Number(parts.find(part=>part.type===key)?.value??0);const now=value("hour")*60+value("minute");const planned=Number(start.slice(0,2))*60+Number(start.slice(3,5));return Math.max(0,now-planned);};
  if(readOnly) return <section className="rounded-2xl border border-[#eee7ea] bg-white p-5 shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold">Chấm công cá nhân</h2><p className="mt-1 text-xs text-[#96848d]">Chỉ xem thông tin chấm công của tài khoản đang đăng nhập.</p></div><div className="flex gap-2"><input aria-label="Ngày chấm công" type="date" value={date} onChange={e=>setDate(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] px-3 text-sm"/><select aria-label="Ca làm việc" value={shift} onChange={e=>setShift(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] px-3 text-sm"><option>Ca chính</option><option>Ca sáng</option><option>Ca chiều</option><option>Ca tối</option><option>Theo lịch phân công</option></select><button onClick={onReload} aria-label="Tải lại" className="grid size-10 place-items-center rounded-lg border border-[#eee5e9]"><RefreshCw size={15}/></button></div></div>{entries.length?entries.map(row=><div key={row.employeeId} className="mt-4 flex items-center justify-between rounded-xl bg-[#faf6f8] px-4 py-3"><div><p className="font-semibold">{row.fullName}</p><p className="mt-1 text-xs text-[#96848d]">{row.code} · {row.position}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${row.status==="present"?"bg-[#eaf5ee] text-[#3b7959]":row.status==="absent"?"bg-[#fff0eb] text-[#b65d48]":"bg-[#f2eef0] text-[#8b7b82]"}`}>{row.status==="present"?`Có mặt${row.lateMinutes?` · Trễ ${row.lateMinutes} phút`:""}`:row.status==="absent"?"Vắng mặt":"Chưa chấm"}</span></div>):<p className="mt-5 text-sm text-[#887780]">Tài khoản này chưa liên kết với hồ sơ giáo viên.</p>}</section>;
  return <>
    {approved&&<div role="status" className="mb-4 rounded-xl border border-[#c4e5d1] bg-[#edf8f1] px-4 py-3 text-sm text-[#347958]">Tháng {date.slice(5)}/{date.slice(0,4)} đã duyệt{approvedByName?` bởi ${approvedByName}`:""}. Không thể sửa chấm công trong tháng này.</div>}
    {future&&<div role="status" className="mb-4 rounded-xl border border-[#f1ddb7] bg-[#fff9ea] px-4 py-3 text-sm text-[#8e681e]">Ngày tương lai chỉ được xem. Ngày đã qua vẫn sửa được khi chưa duyệt.</div>}
    <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Có mặt",present,"text-[#317554]","bg-[#e8f4ed]"],["Vắng mặt",absent,"text-[#b75b46]","bg-[#fff0eb]"],["Đi trễ",lateCount,"text-[#a57118]","bg-[#fbf2df]"],["Tổng phút trễ",`${lateTotal} phút`,"text-[#871827]","bg-[#f8e8eb]"]].map(([label,value,color,bg])=><div key={String(label)} className="flex items-center justify-between rounded-2xl border border-[#eee7ea] bg-white px-4 py-3.5"><span className="text-xs font-medium text-[#85727b]">{label}</span><span className={`rounded-lg px-3 py-1.5 text-sm font-bold ${bg} ${color}`}>{value}</span></div>)}</div>
    <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
      <div className="flex flex-wrap items-end gap-3 border-b border-[#f0eaed] p-4 sm:p-5"><label className="grid gap-1.5 text-[11px] font-semibold text-[#806d76]">Ngày chấm công<input type="date" value={date} onChange={e=>setDate(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] bg-white px-3 text-sm text-[#403138] outline-none focus:border-[#c77d88]"/></label><label className="grid gap-1.5 text-[11px] font-semibold text-[#806d76]">Ca làm việc<select value={shift} onChange={e=>setShift(e.target.value)} className="h-10 min-w-36 rounded-lg border border-[#e9dfe4] bg-white px-3 text-sm text-[#403138] outline-none focus:border-[#c77d88]"><option>Ca chính</option><option>Ca sáng</option><option>Ca chiều</option><option>Ca tối</option><option>Theo lịch phân công</option></select></label><div className="ml-auto flex items-center gap-2"><span className="hidden text-xs text-[#9a8790] sm:block">Đã chấm {marked}/{entries.length}</span><button onClick={onReload} aria-label="Tải lại bảng" className="grid size-10 place-items-center rounded-lg border border-[#eee5e9] text-[#806d76] hover:bg-[#fbf7f9]"><RefreshCw size={15}/></button><button onClick={onSave} disabled={busy||loading||!entries.length||!editable} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white transition hover:bg-[#6b111e] disabled:cursor-not-allowed disabled:opacity-50"><Check size={15}/>{busy?"Đang lưu…":"Lưu bảng công"}</button>{canApprove&&onApprove&&<button type="button" onClick={onApprove} disabled={busy||loading} className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#c4e5d1] bg-[#edf8f1] px-4 text-xs font-semibold text-[#347958] disabled:opacity-50">Duyệt tháng {date.slice(5)}/{date.slice(0,4)}</button>}</div></div>
      {entries.length?<div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">NHÂN SỰ</th><th className="px-3 py-3">TRẠNG THÁI</th><th className="px-3 py-3">SỐ PHÚT TRỄ</th><th className="px-3 py-3">GHI CHÚ</th><th className="px-3 py-3">NGƯỜI GHI NHẬN</th></tr></thead><tbody>{entries.map(row=><tr key={row.employeeId} className="border-t border-[#f3edf0] align-middle"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold text-[#3d3036]">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}{row.position?` · ${row.position}`:""}</span>{scheduleMode&&<span className="mt-1 block text-[10px] font-medium text-[#806d76]">Lịch: {row.scheduledStart?.slice(0,5)}–{row.scheduledEnd?.slice(0,5)} · {(row.scheduledTypes??"").split(",").filter(Boolean).map(type=>type==="consulting"?"Tư vấn":type==="assistant"?"Trợ giảng":"Dạy chính").join(", ")}</span>}</span></div></td><td className="px-3 py-3.5"><div className="flex gap-1.5"><button onClick={()=>updateEntry(row.employeeId,{status:"present",lateMinutes:row.status==="present"?row.lateMinutes??0:scheduleMode?lateFromSchedule(row.scheduledStart):0})} disabled={!editable} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${row.status==="present"?"bg-[#e7f3ec] text-[#347958] ring-1 ring-[#b5d8c3]":"border border-[#eee5e9] bg-white text-[#84737b] hover:bg-[#f8fbf9]"}`}>Có mặt</button><button onClick={()=>updateEntry(row.employeeId,{status:"absent",lateMinutes:0})} disabled={!editable} className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${row.status==="absent"?"bg-[#fff0eb] text-[#b65d48] ring-1 ring-[#f1c8bc]":"border border-[#eee5e9] bg-white text-[#84737b] hover:bg-[#fff9f7]"}`}>Vắng mặt</button></div>{!row.status&&<span className="mt-1.5 block text-[10px] text-[#b98545]">Chưa chấm</span>}</td><td className="px-3 py-3.5"><div className="flex items-center gap-2"><input type="number" min="0" max="1440" value={row.status==="present"?row.lateMinutes??0:0} disabled={!editable||row.status!=="present"} onChange={e=>updateEntry(row.employeeId,{lateMinutes:Math.max(0,Number(e.target.value)||0)})} className="h-9 w-[84px] rounded-lg border border-[#e9dfe4] px-2.5 text-sm outline-none focus:border-[#c77d88] disabled:bg-[#f8f6f7] disabled:text-[#b6a8ae]"/><span className="text-xs text-[#9b8991]">phút</span></div></td><td className="px-3 py-3.5"><input value={row.note??""} disabled={!editable} onChange={e=>updateEntry(row.employeeId,{note:e.target.value})} placeholder={row.status==="absent"?"Lý do vắng…":"Ghi chú…"} className="h-9 w-48 rounded-lg border border-[#eee5e9] px-3 text-xs outline-none placeholder:text-[#b5a5ac] focus:border-[#c77d88]"/></td><td className="px-3 py-3.5 text-xs text-[#897780]">{row.recordedByName||"—"}</td></tr>)}</tbody></table><div className="border-t border-[#f0eaed] bg-[#fdfbfc] px-5 py-3 text-[11px] text-[#96848d]"></div></div>:<EmptyState icon={UserRoundCheck} title={loading?"Đang tải danh sách…":"Chưa có nhân sự để chấm công"} detail={scheduleMode?"Chưa có nhân viên nào được phân công trong ngày này.":"Thêm nhân sự đang hoạt động trước, sau đó danh sách sẽ xuất hiện tại đây."}/>}
    </section>
  </>;
}

function ReportPanel({month,setMonth,rows,onExport,loading}:{month:string;setMonth:(value:string)=>void;rows:Array<{employeeId:number;code:string;fullName:string;position:string;presentDays:number;absentDays:number;lateCount:number;lateMinutes:number;consultingHours:number;assistantHours:number;leadTeacherHours:number;workedHours:number}>;onExport:()=>void;loading:boolean}) {
  const total=rows.reduce((x,row)=>({present:x.present+Number(row.presentDays||0),absent:x.absent+Number(row.absentDays||0),late:x.late+Number(row.lateCount||0),minutes:x.minutes+Number(row.lateMinutes||0),consulting:x.consulting+Number(row.consultingHours||0),assistant:x.assistant+Number(row.assistantHours||0),lead:x.lead+Number(row.leadTeacherHours||0),hours:x.hours+Number(row.workedHours||0)}),{present:0,absent:0,late:0,minutes:0,consulting:0,assistant:0,lead:0,hours:0});
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex flex-wrap items-end gap-3 border-b border-[#f0eaed] p-4 sm:p-5"><div className="mr-auto"><h2 className="font-bold">Bảng tổng hợp chấm công</h2><p className="mt-1 text-xs text-[#96848d]">Giờ làm lấy từ lịch phân công của những ngày có mặt, trừ phút đi trễ</p></div><label className="grid gap-1.5 text-[11px] font-semibold text-[#806d76]">Tháng<input type="month" value={month} onChange={e=>setMonth(e.target.value)} className="h-10 rounded-lg border border-[#e9dfe4] bg-white px-3 text-sm text-[#403138] outline-none focus:border-[#c77d88]"/></label><button onClick={onExport} disabled={!rows.length} className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#e9dfe4] px-3 text-xs font-semibold text-[#6f5360] hover:bg-[#fbf7f9] disabled:opacity-40"><ArrowDownToLine size={15}/> Xuất CSV</button></div>
    <div className="grid gap-px bg-[#f0eaed] sm:grid-cols-2 xl:grid-cols-4">{[["Giờ tư vấn",total.consulting.toFixed(1),"text-[#347958]"],["Giờ trợ giảng",total.assistant.toFixed(1),"text-[#416a9a]"],["Giờ dạy chính",total.lead.toFixed(1),"text-[#a57118]"],["Tổng giờ",total.hours.toFixed(1),"text-[#871827]"]].map(([label,value,color])=><div key={String(label)} className="bg-white px-5 py-4"><p className="text-[11px] text-[#8e7a83]">{label}</p><p className={`mt-1 text-xl font-bold ${color}`}>{value}</p></div>)}</div>
    {rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">NHÂN SỰ</th><th className="px-3 py-3 text-center">CÓ MẶT</th><th className="px-3 py-3 text-center">VẮNG</th><th className="px-3 py-3 text-right">PHÚT TRỄ</th><th className="px-3 py-3 text-right">TƯ VẤN</th><th className="px-3 py-3 text-right">TRỢ GIẢNG</th><th className="px-3 py-3 text-right">DẠY CHÍNH</th><th className="px-5 py-3 text-right">TỔNG GIỜ</th></tr></thead><tbody>{rows.map(row=><tr key={row.employeeId} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold text-[#3d3036]">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}{row.position?` · ${row.position}`:""}</span></span></div></td><td className="px-3 py-3.5 text-center font-semibold text-[#347958]">{row.presentDays||0}</td><td className="px-3 py-3.5 text-center font-semibold text-[#b65d48]">{row.absentDays||0}</td><td className="px-3 py-3.5 text-right">{row.lateMinutes||0}</td><td className="px-3 py-3.5 text-right">{Number(row.consultingHours||0).toFixed(1)}</td><td className="px-3 py-3.5 text-right">{Number(row.assistantHours||0).toFixed(1)}</td><td className="px-3 py-3.5 text-right">{Number(row.leadTeacherHours||0).toFixed(1)}</td><td className="px-5 py-3.5 text-right font-bold text-[#871827]">{Number(row.workedHours||0).toFixed(1)}</td></tr>)}</tbody></table></div>:<EmptyState icon={CalendarCheck2} title={loading?"Đang tải báo cáo…":"Chưa có dữ liệu chấm công"} detail="Sau khi lưu bảng chấm công trong ngày, số liệu sẽ được tổng hợp tại đây."/>}
  </section>;
}

function UsersPanel({rows,roles,currentEmail,onEdit,onToggle,onRole}:{rows:CenterUser[];roles:RolePermission[];currentEmail:string;onEdit:(row:CenterUser)=>void;onToggle:(row:CenterUser)=>void;onRole:(row:CenterUser,nextRole:CenterRole)=>void}) {
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Tài khoản được phép đăng nhập</h2><p className="mt-1 text-xs text-[#96848d]">Cấp email đăng nhập và gán vai trò. Quyền chi tiết nằm ở mục Phân quyền.</p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} tài khoản</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3"></th><th className="px-4 py-3">QUYỀN</th><th className="px-4 py-3">TRẠNG THÁI</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName||row.email} small/><span><span className="block font-semibold">{row.fullName||row.email}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.email}{row.email===currentEmail?" · Bạn":""}{row.employeeName?` · ${row.employeeName}`:""}</span></span></div></td><td className="px-4 py-3.5"><span className="rounded-full bg-[#f4eef1] px-2.5 py-1 text-[10px] font-semibold text-[#6d5560]">{roles.find(item=>item.role===row.role)?.name??row.role}</span></td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td><td className="px-4 py-3.5 text-right"><select aria-label="Vai trò của tài khoản" disabled={row.email===currentEmail} value={row.role} onChange={event=>onRole(row,event.target.value)} className="h-8 rounded-lg border border-[#eadfe4] bg-white px-2 text-xs font-semibold text-[#705763] disabled:opacity-40">{(roles.length?roles:[{role:"admin",name:"Admin",permissions:[]},{role:"manager",name:"Quản lý",permissions:[]},{role:"cashier",name:"Thu ngân",permissions:[]},{role:"teacher",name:"Giáo viên",permissions:[]}]).map(item=><option key={item.role} value={item.role}>{item.name}</option>)}</select><button onClick={()=>onEdit(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa hồ sơ</button><button disabled={row.email===currentEmail} onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4] disabled:cursor-not-allowed disabled:opacity-40">{row.status==="active"?"Khóa":"Mở khóa"}</button></td></tr>)}</tbody></table></div>:<EmptyState icon={UserRound} title="Chưa có tài khoản" detail="Thêm email Google của nhân viên để cấp quyền truy cập hệ thống."/>}</section>;
}

function RolePermissionsPanel({roles,busy,onSave,onCreate}:{roles:RolePermission[];busy:boolean;onSave:(role:CenterRole,permissions:PermissionKey[])=>void;onCreate:(name:string)=>void}) {
  const roleOrder = roles.length ? roles.map(item=>item.role) : ["admin","manager","cashier","teacher"];
  const [selectedRole,setSelectedRole]=useState<CenterRole>("manager");
  const [roleName,setRoleName]=useState("");
  const [draft,setDraft]=useState<PermissionKey[]>(defaultRolePermissions.manager);
  const readOnly=selectedRole==="admin";
  useEffect(()=>{const current=roles.find(item=>item.role===selectedRole);const fallback=selectedRole in defaultRolePermissions?defaultRolePermissions[selectedRole as keyof typeof defaultRolePermissions]:[];setDraft(current?.permissions??fallback);},[roles,selectedRole]);
  function toggle(permission:PermissionKey){if(readOnly||permission==="users.manage")return;setDraft(current=>current.includes(permission)?current.filter(value=>value!==permission):[...current,permission]);}
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]">
    <header className="flex flex-wrap items-end gap-3 border-b border-[#f0eaed] px-5 py-4"><div className="mr-auto"><h2 className="font-bold">Phân quyền theo vai trò</h2><p className="mt-1 text-xs text-[#96848d]">Chọn một vai trò để xem chức năng được phép. Admin chỉ xem, không sửa. Vai trò mới dùng được khi cấp tài khoản.</p></div><form className="flex gap-2" onSubmit={event=>{event.preventDefault();const name=roleName.trim();if(!name)return;onCreate(name);setRoleName("");}}><input value={roleName} onChange={event=>setRoleName(event.target.value)} placeholder="Tên vai trò mới" className="h-10 rounded-lg border border-[#e8dfe3] px-3 text-sm"/><button disabled={busy||roleName.trim().length<2} className="h-10 rounded-lg border border-[#871827] px-3 text-xs font-semibold text-[#871827] disabled:opacity-50">Thêm vai trò</button></form></header>
    <div className="grid gap-2 border-b border-[#f0eaed] p-4 sm:grid-cols-2 xl:grid-cols-4">{roleOrder.map(key=>{const saved=roles.find(item=>item.role===key);const count=(key===selectedRole?draft:saved?.permissions??defaultRolePermissions[key as keyof typeof defaultRolePermissions]??[]).length;const active=selectedRole===key;return <button key={key} type="button" onClick={()=>setSelectedRole(key)} className={`rounded-xl border px-4 py-3 text-left ${active?"border-[#871827] bg-[#f8e8eb]":"border-[#eee7ea] bg-white hover:bg-[#fcfafb]"}`}><span className="block text-sm font-bold text-[#30232a]">{roles.find(item=>item.role===key)?.name??roleNames[key as keyof typeof roleNames]??key}</span><span className="mt-1 block text-[11px] text-[#8d7780]">{count} quyền{key==="admin"?" · chỉ xem":""}</span></button>;})}</div>
    <div className="flex items-center justify-between gap-3 px-5 pt-4"><p className="text-sm font-semibold text-[#493b42]">Đang xem: {roles.find(item=>item.role===selectedRole)?.name??roleNames[selectedRole as keyof typeof roleNames]??selectedRole}</p>{!readOnly&&<button disabled={busy} onClick={()=>onSave(selectedRole,draft)} className="h-10 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white disabled:opacity-50">Lưu quyền</button>}</div>
    <div className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">{permissionGroups.map(group=><fieldset key={group.title} className="rounded-xl border border-[#f0e9ed] p-4"><legend className="px-1 text-sm font-bold text-[#493b42]">{group.title}</legend><div className="space-y-2">{group.items.map(item=>{const locked=readOnly||item.key==="users.manage";return <label key={item.key} className={"flex items-start gap-2.5 text-xs " + (locked?"cursor-default text-[#8d7780]":"cursor-pointer text-[#705f67]")}><input type="checkbox" disabled={locked} checked={draft.includes(item.key)} onChange={()=>toggle(item.key)} className="mt-0.5 accent-[#871827]"/><span>{item.label}{item.key==="users.manage"?" (chỉ Admin)":""}</span></label>;})}</div></fieldset>)}</div>
  </section>;
}

function UserModal({roles,user,onClose,onSubmit,busy,error,employees}:{roles:RolePermission[];user:CenterUser|null;onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;busy:boolean;error:string;employees:Employee[]}) {
  const input="h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
  const label="grid gap-1.5 text-xs font-semibold text-[#6c5962]";
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-labelledby="user-modal-title" className="my-4 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-[#f0e9ed] px-5 py-4 sm:px-6"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Hạnh Phúc Center</p><h2 id="user-modal-title" className="mt-1 text-lg font-bold text-[#33242b]">{user?"Sửa thông tin user":"Thêm tài khoản đăng nhập"}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div><form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6"><label className={label}>Email Google *<input name="email" type="email" required readOnly={!!user} defaultValue={user?.email??""} className={input+" read-only:bg-[#f8f6f7]"} placeholder="ten@gmail.com"/></label><label className={label}>Tên hiển thị<input name="fullName" defaultValue={user?.fullName??""} required className={input} placeholder="Tên nhân viên"/></label><label className={label}>Vai trò<select name="role" defaultValue={user?.role??"manager"} className={input}>{(roles.length?roles:[{role:"manager",name:"Quản lý",permissions:[]},{role:"cashier",name:"Thu ngân",permissions:[]},{role:"teacher",name:"Giáo viên",permissions:[]},{role:"admin",name:"Admin",permissions:[]}]).map(item=><option key={item.role} value={item.role}>{item.name}</option>)}</select></label><label className={label}>Hồ sơ nhân sự<select name="employeeId" defaultValue={user?.employeeId?String(user.employeeId):""} className={input}><option value="">Chỉ cần chọn nếu là giáo viên</option>{employees.map(employee=><option key={employee.id} value={employee.id}>{employee.code} · {employee.fullName}</option>)}</select></label>{error&&<p role="alert" className="rounded-lg bg-[#fff4f4] px-3 py-2 text-xs text-[#a23848]">{error}</p>}<div className="flex justify-end gap-2 border-t border-[#f0e9ed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e8dfe3] px-4 text-sm font-semibold text-[#705763]">Hủy</button><button disabled={busy} className="h-10 rounded-lg bg-[#871827] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy?"Đang lưu…":user?"Lưu thay đổi":"Cấp quyền"}</button></div></form></section></div>;
}

function EmployeePanel({rows,loading,onEdit,onToggle,readOnly=false}:{rows:Employee[];loading:boolean;readOnly?:boolean;onEdit:(row:Employee)=>void;onToggle:(row:Employee)=>void}) {
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Danh sách nhân sự</h2><p className="mt-1 text-xs text-[#96848d]"></p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} hồ sơ</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">NHÂN SỰ</th><th className="px-4 py-3">VỊ TRÍ</th><th className="px-4 py-3">CHUYÊN MÔN</th><th className="px-4 py-3">ĐIỆN THOẠI</th><th className="px-4 py-3">TRẠNG THÁI</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}</span></span></div></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.position||"—"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.specialty||"—"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.phone||"—"}</td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td><td className="px-4 py-3.5 text-right"><button disabled={readOnly} onClick={()=>onEdit(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa</button><button disabled={readOnly} onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{row.status==="active"?"Tạm ngưng":"Kích hoạt"}</button></td></tr>)}</tbody></table></div>:<EmptyState icon={Users} title={loading?"Đang tải danh sách…":"Chưa có hồ sơ nhân sự"} detail="Thêm nhân viên và giáo viên để quản lý thông tin và ghi nhận chấm công."/>}</section>;
}

type WaitingAdmission = {id:number;studentName:string;studentCode:string;phone:string;courseName:string;status:string;tuitionStatus:"paid"|"unpaid"|null;classId:number|null};

function WaitingClassPanel({classes,onRefresh}:{classes:CenterClass[];onRefresh:()=>Promise<void>}) {
  const [admissions,setAdmissions]=useState<WaitingAdmission[]>([]);
  const [selected,setSelected]=useState<Record<number,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const reload=useCallback(async()=>{
    setLoading(true);setError("");
    try { const data=await api<{admissions:WaitingAdmission[]}>("/api/admissions");setAdmissions(data.admissions.filter(row=>row.status==="waiting_class"));setSelected(current=>{const next={...current};for(const row of data.admissions)if(row.status==="waiting_class"&&row.classId&&!next[row.id])next[row.id]=String(row.classId);return next;}); }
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

function StudentPanel({rows,loading,onEdit,onToggle,onDelete,readOnly=false,canDelete=false,canManageReception=false,classes,onRefresh}:{rows:Student[];loading:boolean;onEdit:(row:Student)=>void;onToggle:(row:Student)=>void;onDelete:(row:Student)=>void;readOnly?:boolean;canDelete?:boolean;canManageReception?:boolean;classes:CenterClass[];onRefresh:()=>Promise<void>}) {
  return <div className="space-y-5">{!readOnly&&canManageReception&&<WaitingClassPanel classes={classes} onRefresh={onRefresh}/>}<section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Danh sách học viên</h2><p className="mt-1 text-xs text-[#96848d]">{readOnly}</p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} hồ sơ</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">HỌC VIÊN</th><th className="px-4 py-3">ĐIỆN THOẠI</th><th className="px-4 py-3">PHỤ HUYNH</th><th className="px-4 py-3">LỚP ĐANG HỌC</th><th className="px-4 py-3">TRẠNG THÁI</th>{(!readOnly||canDelete)&&<th className="px-4 py-3 text-right">THAO TÁC</th>}</tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><div className="flex items-center gap-3"><Avatar name={row.fullName} small/><span><span className="block font-semibold">{row.fullName}</span><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code}</span></span></div></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.phone||"—"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.guardianName||"—"}{row.guardianPhone&&<span className="mt-1 block text-[10px] text-[#9b8991]">{row.guardianPhone}</span>}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.classNames||"Chưa xếp lớp"}</td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td>{(!readOnly||canDelete)&&<td className="px-4 py-3.5 text-right">{!readOnly&&<><button onClick={()=>onEdit(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa</button><button onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{row.status==="active"?"Tạm ngưng":"Kích hoạt"}</button></>}{canDelete&&<button onClick={()=>onDelete(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#b42332] hover:bg-[#fff0f1]">Xóa</button>}</td>}</tr>)}</tbody></table></div>:<EmptyState icon={GraduationCap} title={loading?"Đang tải danh sách…":"Chưa có hồ sơ học viên"} detail="Thêm học viên, ghi thông tin liên hệ và xếp vào lớp phù hợp."/>}</section></div>;
}

function ClassPanel({rows,loading,onSelect,onEdit,onToggle,readOnly=false}:{rows:CenterClass[];loading:boolean;readOnly?:boolean;onSelect:(row:CenterClass)=>void;onEdit:(row:CenterClass)=>void;onToggle:(row:CenterClass)=>void}) {
  return <section className="overflow-hidden rounded-2xl border border-[#eee7ea] bg-white shadow-[0_6px_24px_rgba(61,25,39,.035)]"><div className="flex items-center justify-between border-b border-[#f0eaed] px-5 py-4"><div><h2 className="font-bold">Danh sách lớp học</h2><p className="mt-1 text-xs text-[#96848d]">Chọn một lớp để xem lịch và đánh giá</p></div><span className="rounded-full bg-[#f8e8eb] px-3 py-1 text-xs font-semibold text-[#871827]">{rows.length} lớp</span></div>{rows.length?<div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-[#fcfafb] text-[10px] font-bold tracking-[.08em] text-[#9b8790]"><tr><th className="px-5 py-3">LỚP HỌC</th><th className="px-4 py-3">KHÓA HỌC</th><th className="px-4 py-3">GIÁO VIÊN</th><th className="px-4 py-3">LỊCH HỌC</th><th className="px-4 py-3">SĨ SỐ</th><th className="px-4 py-3">TRẠNG THÁI</th><th className="px-4 py-3 text-right">THAO TÁC</th></tr></thead><tbody>{rows.map(row=><tr key={row.id} className="border-t border-[#f3edf0]"><td className="px-5 py-3.5"><button onClick={()=>onSelect(row)} className="block text-left font-semibold text-[#871827] hover:underline">{row.name}</button><span className="mt-0.5 block text-[11px] text-[#a18c95]">{row.code} · {row.room||"Chưa xếp phòng"}</span></td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.courseName}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.teacherName||"Chưa phân công"}</td><td className="px-4 py-3.5 text-xs text-[#75646c]">{row.schedule||"—"}<span className="mt-1 block text-[10px] text-[#9b8991]">{row.startTime&&row.endTime?`${row.startTime.slice(0,5)}–${row.endTime.slice(0,5)}`:""}</span></td><td className="px-4 py-3.5 text-xs font-medium text-[#75646c]">{row.studentCount}/{row.capacity}</td><td className="px-4 py-3.5"><StatusPill status={row.status}/></td><td className="px-4 py-3.5 text-right"><button onClick={()=>onSelect(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Chi tiết</button><button disabled={readOnly} onClick={()=>onEdit(row)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#871827] hover:bg-[#f7e9eb]">Sửa</button><button disabled={readOnly} onClick={()=>onToggle(row)} className="ml-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#84737b] hover:bg-[#f6f2f4]">{row.status==="active"?"Tạm ngưng":"Kích hoạt"}</button></td></tr>)}</tbody></table></div>:<EmptyState icon={BookOpen} title={loading?"Đang tải danh sách…":"Chưa có lớp học"} detail="Tạo lớp, chọn khóa học và phân công giáo viên để bắt đầu."/>}</section>;
}

function StatusPill({status}:{status:string}) {const active=status==="active";return <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${active?"bg-[#eaf5ee] text-[#3b7959]":"bg-[#f2eef0] text-[#8b7b82]"}`}>{active?"Đang hoạt động":"Tạm ngưng"}</span>;}

function DataModal({type,editing,employees,classes,courses,onClose,onSubmit,busy,error}:{type:FormType;editing:Record<string,unknown>|null;employees:Employee[];classes:CenterClass[];courses:Course[];onClose:()=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;busy:boolean;error:string}) {
  const title=type==="employee"?"nhân sự":type==="student"?"học viên":"lớp học";
  const row=editing??{};
  const selectedCourse=courses.find(course=>course.name===String(row.courseName??""));
  const selectedWeekdayCount=classWeekdays.filter(day=>String(row.schedule??"").includes(day.label)).length;
  const defaultSessionCount=selectedCourse?(selectedCourse.lessonCount||selectedCourse.durationMonths*4*Math.max(1,selectedWeekdayCount)):"";
  const input="h-10 w-full rounded-lg border border-[#e8dfe3] bg-white px-3 text-sm outline-none transition placeholder:text-[#b2a2a9] focus:border-[#c77682] focus:ring-4 focus:ring-[#871827]/[.07]";
  const label="grid gap-1.5 text-xs font-semibold text-[#6c5962]";
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#24151d]/45 p-4 backdrop-blur-[2px]" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-labelledby="data-modal-title" className="my-4 w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-start justify-between border-b border-[#f0e9ed] px-5 py-4 sm:px-6"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#a64c59]">Hạnh Phúc Center</p><h2 id="data-modal-title" className="mt-1 text-lg font-bold capitalize text-[#33242b]">{editing?"Cập nhật":"Thêm"} {title}</h2></div><button className="rounded-lg p-2 text-[#856f7a] hover:bg-[#f7eff1]" onClick={onClose} aria-label="Đóng"><X size={18}/></button></div>
  <form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">
    {type==="employee"&&<><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Họ và tên *<input name="fullName" required defaultValue={String(row.fullName??"")} className={input} placeholder="Nguyễn Văn A"/></label><label className={label}>Số điện thoại<input name="phone" defaultValue={String(row.phone??"")} className={input} placeholder="09xx xxx xxx"/></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Vị trí<input name="position" defaultValue={String(row.position??"")} className={input} placeholder="Giáo viên / Tư vấn viên"/></label><label className={label}>Chuyên môn<input name="specialty" defaultValue={String(row.specialty??"")} className={input} placeholder="Tin học, tiếng Anh…"/></label></div></>}
    {type==="student"&&<><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Họ và tên học viên *<input name="fullName" required defaultValue={String(row.fullName??"")} className={input} placeholder="Nguyễn Minh Anh"/></label><label className={label}>Số điện thoại<input name="phone" defaultValue={String(row.phone??"")} className={input} placeholder="09xx xxx xxx"/></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Tên phụ huynh/người liên hệ<input name="guardianName" defaultValue={String(row.guardianName??"")} className={input}/></label><label className={label}>Điện thoại phụ huynh<input name="guardianPhone" defaultValue={String(row.guardianPhone??"")} className={input}/></label></div><label className={label}>Xếp vào lớp<select name="classId" defaultValue={String(row.classId??"")} className={input}><option value="">Chưa xếp lớp</option>{classes.filter(c=>c.status==="active").map(c=><option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></label><label className={label}>Ghi chú<textarea name="note" rows={2} defaultValue={String(row.note??"")} className="w-full rounded-lg border border-[#e8dfe3] px-3 py-2 text-sm outline-none focus:border-[#c77682]" placeholder="Thông tin cần lưu ý…"/></label></>}
    {type==="class"&&<><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Tên lớp *<input name="name" required defaultValue={String(row.name??"")} className={input} placeholder="Tin học nền tảng K01"/></label><label className={label}>Khóa học *<select name="courseName" required defaultValue={String(row.courseName??"")} onChange={e=>{const course=courses.find(item=>item.name===e.target.value);const form=e.currentTarget.form;const field=form?.elements.namedItem("sessionCount") as HTMLInputElement|null;const days=form?.querySelectorAll<HTMLInputElement>('input[name="scheduleDays"]:checked').length??0;if(field&&course)field.value=String(course.lessonCount||course.durationMonths*4*Math.max(1,days));}} className={input}><option value="" disabled>Chọn khóa học</option>{Boolean(row.courseName)&&!courses.some(course=>course.name===row.courseName)&&<option value={String(row.courseName)}>{String(row.courseName)}</option>}{courses.filter(course=>course.status==="active").map(course=><option key={course.id} value={course.name}>{course.name}{course.lessonCount?` · ${course.lessonCount} buổi`:""}</option>)}</select></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Giáo viên<select name="teacherId" defaultValue={String(row.teacherId??"")} className={input}><option value="">Chưa phân công</option>{employees.filter(e=>e.status==="active").map(e=><option key={e.id} value={e.id}>{e.fullName}</option>)}</select></label><label className={label}>Nhân viên chăm sóc lớp<select name="careEmployeeId" defaultValue={String(row.careEmployeeId??"")} className={input}><option value="">Chưa phân công</option>{employees.filter(e=>e.status==="active").map(e=><option key={e.id} value={e.id}>{e.fullName}</option>)}</select></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Phòng học<input name="room" defaultValue={String(row.room??"")} className={input} placeholder="Phòng A01"/></label><label className={label}>Ngày bắt đầu học *<input name="startDate" type="date" required defaultValue={String(row.startDate??localToday())} className={input}/></label></div><fieldset className="grid gap-2 sm:col-span-2"><legend className={label}>Thứ học *</legend><div className="flex flex-wrap gap-2">{classWeekdays.map(day=><label key={day.value} className="inline-flex items-center gap-2 rounded-lg border border-[#eee5e9] px-3 py-2 text-xs font-medium text-[#6c5962]"><input type="checkbox" name="scheduleDays" value={day.value} defaultChecked={String(row.schedule??"").includes(day.label)} onChange={e=>{const form=e.currentTarget.form;const courseName=(form?.elements.namedItem("courseName") as HTMLSelectElement|null)?.value;const course=courses.find(item=>item.name===courseName);const field=form?.elements.namedItem("sessionCount") as HTMLInputElement|null;const days=form?.querySelectorAll<HTMLInputElement>('input[name="scheduleDays"]:checked').length??0;if(field&&course)field.value=String(course.lessonCount||course.durationMonths*4*Math.max(1,days));}} className="accent-[#871827]"/>{day.label}</label>)}</div></fieldset><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Giờ bắt đầu *<input name="startTime" type="time" required defaultValue={String(row.startTime??"")} className={input}/></label><label className={label}>Giờ kết thúc *<input name="endTime" type="time" required defaultValue={String(row.endTime??"")} className={input}/></label></div><div className="grid gap-4 sm:grid-cols-2"><label className={label}>Số buổi cần xếp *<input name="sessionCount" type="number" min="1" max="500" required defaultValue={String(defaultSessionCount)} className={input}/><span className="font-normal text-[#96848d]">Tự điền theo khóa học và số thứ học; tự bỏ qua ngày nghỉ lễ/Tết.</span></label><label className={label}>Sĩ số tối đa<input name="capacity" type="number" min="1" defaultValue={String(row.capacity??15)} className={input}/></label></div></>}
    {editing&&<label className="flex items-center gap-2 text-xs font-medium text-[#6e5b64]"><input type="checkbox" name="status" value="inactive" defaultChecked={row.status==="inactive"} onChange={e=>{const hidden=e.currentTarget.form?.querySelector<HTMLInputElement>('input[name="status"][type="hidden"]');if(hidden)hidden.value=e.currentTarget.checked?"inactive":"active";}}/>Tạm ngưng {title}</label>}
    {editing&&<input type="hidden" name="status" value={String(row.status??"active")}/>}
    {error&&<p className="rounded-lg bg-[#fff3f3] px-3 py-2 text-xs text-[#a33c4c]">{error}</p>}
    <div className="flex justify-end gap-2 border-t border-[#f1eaed] pt-4"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#e9dfe4] px-4 text-xs font-semibold text-[#76636d] hover:bg-[#fbf8f9]">Hủy</button><button type="submit" disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#871827] px-4 text-xs font-semibold text-white hover:bg-[#6b111e] disabled:opacity-60"><Check size={14}/>{busy?"Đang lưu…":editing?"Lưu thay đổi":"Lưu thông tin"}</button></div>
  </form></section></div>;
}
