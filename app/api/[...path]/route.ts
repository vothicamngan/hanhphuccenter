import { randomUUID } from "node:crypto";
import { execute, row, rows, transaction } from "@/db";
import { accessFor, dateInVietnam, isAccessResponse, nextCode, text, validDate, type CenterAccess, type CenterRole } from "@/lib/center-api";
import { defaultRolePermissions, normalizePermissions, permissionGroups, roleNames, type PermissionKey } from "@/lib/permissions";
import { isVietnameseHoliday } from "@/lib/vietnamese-holidays";
import { ensureEntranceTestSchema, gradeStructuredAnswer, inferMediaExtension, loadExamBundle, saveBase64Media, type QuestionType } from "@/lib/entrance-test";

type Body = Record<string, unknown>;
const json = (body: unknown, status = 200) => Response.json(body, { status });
const fail = (error: string, status = 400) => json({ error }, status);
const num = (value: unknown) => Number(value);
const hasPermission = (access: CenterAccess, permission: PermissionKey) => access.role === "admin" || access.permissions.includes(permission);
const weekdayLabels:Record<number,string>={1:"Thứ 2",2:"Thứ 3",3:"Thứ 4",4:"Thứ 5",5:"Thứ 6",6:"Thứ 7",7:"Chủ nhật"};

function nextClassWeekdayInSchedule(current: number, weekdays: number[]) {
  const sorted = [...weekdays].sort((a, b) => a - b);
  for (const day of sorted) if (day > current) return day;
  return sorted[0];
}

function prevClassWeekdayInSchedule(current: number, weekdays: number[]) {
  const sorted = [...weekdays].sort((a, b) => a - b);
  for (let index = sorted.length - 1; index >= 0; index--) {
    if (sorted[index] < current) return sorted[index];
  }
  return sorted[sorted.length - 1];
}

function calendarDaysBetweenWeekdays(fromWeekday: number, targetWeekday: number, direction: 1 | -1) {
  if (direction === 1) {
    if (targetWeekday > fromWeekday) return targetWeekday - fromWeekday;
    return 7 - fromWeekday + targetWeekday;
  }
  if (targetWeekday < fromWeekday) return fromWeekday - targetWeekday;
  return fromWeekday + 7 - targetWeekday;
}

function generateClassDates(startDate: string, weekdays: number[], count: number): string[] {
  if (!weekdays.length || count < 1 || !validDate(startDate)) return [];
  let cursor = startDate;
  if (!weekdays.includes(isoWeekdayFromDate(cursor))) {
    const date = new Date(`${cursor}T12:00:00Z`);
    for (let scanned = 0; scanned < 366; scanned++) {
      date.setUTCDate(date.getUTCDate() + 1);
      const isoDate = date.toISOString().slice(0, 10);
      if (weekdays.includes(isoWeekdayFromDate(isoDate)) && !isVietnameseHoliday(isoDate)) {
        cursor = isoDate;
        break;
      }
    }
  }
  const dates: string[] = [cursor];
  while (dates.length < count) {
    const next = shiftClassLessonDate(cursor, weekdays, 1);
    if (next === cursor) break;
    dates.push(next);
    cursor = next;
  }
  return dates;
}

function parseWeekdaysFromSchedule(schedule: string) {
  return [...new Set(Object.keys(weekdayLabels).map(Number).filter(day => schedule.includes(weekdayLabels[day])))].filter(day => day >= 1 && day <= 7).sort((a, b) => a - b);
}

function isoWeekdayFromDate(isoDate: string) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  return date.getUTCDay() || 7;
}

/** Chỉ kiểm tra thứ trong tuần (Thứ 2…Chủ nhật) — dùng khi người dùng tự chọn ngày buổi học. */
function isClassLessonWeekday(isoDate: string, weekdays: number[]) {
  return weekdays.includes(isoWeekdayFromDate(isoDate));
}

/** Ngày hợp lệ khi sinh lịch tự động: đúng thứ học và không rơi vào ngày lễ. */
function isClassLessonDay(isoDate: string, weekdays: number[]) {
  return isClassLessonWeekday(isoDate, weekdays) && !isVietnameseHoliday(isoDate);
}

/** Buổi kế tiếp trong lịch (T7 → CN cùng tuần), vẫn giữ CN dù trùng ngày lễ khi đó là buổi học ngay sau. */
function shiftClassLessonDate(fromDate: string, weekdays: number[], direction: 1 | -1) {
  if (!weekdays.length) return fromDate;
  const fromWeekday = isoWeekdayFromDate(fromDate);
  const targetWeekday = direction === 1
    ? nextClassWeekdayInSchedule(fromWeekday, weekdays)
    : prevClassWeekdayInSchedule(fromWeekday, weekdays);
  const expectedDays = calendarDaysBetweenWeekdays(fromWeekday, targetWeekday, direction);
  const anchor = new Date(`${fromDate}T12:00:00Z`);
  const date = new Date(anchor.getTime());
  for (let scanned = 0; scanned < 366; scanned++) {
    date.setUTCDate(date.getUTCDate() + direction);
    const isoDate = date.toISOString().slice(0, 10);
    if ((date.getUTCDay() || 7) !== targetWeekday) continue;
    const actualDays = Math.round(Math.abs(date.getTime() - anchor.getTime()) / 86_400_000);
    if (actualDays !== expectedDays) continue;
    return isoDate;
  }
  return fromDate;
}

function rebuildSessionDates(anchorSessionNumber: number, anchorDate: string, sessionNumbers: number[], weekdays: number[]) {
  const sorted = [...sessionNumbers].sort((a, b) => a - b);
  const dates: Record<number, string> = { [anchorSessionNumber]: anchorDate };
  let cursor = anchorDate;
  for (const number of sorted) {
    if (number > anchorSessionNumber) {
      cursor = shiftClassLessonDate(cursor, weekdays, 1);
      dates[number] = cursor;
    }
  }
  cursor = anchorDate;
  for (const number of [...sorted].reverse()) {
    if (number < anchorSessionNumber) {
      cursor = shiftClassLessonDate(cursor, weekdays, -1);
      dates[number] = cursor;
    }
  }
  return dates;
}

async function bodyOf(request: Request): Promise<Body> {
  try { const body = await request.json(); return body && typeof body === "object" && !Array.isArray(body) ? body as Body : {}; }
  catch { return {}; }
}

async function ensureEnrollmentSchema() {
  await ensureColumn("student_enrollments", "start_session_number", "INT NOT NULL DEFAULT 1");
}

async function normalizeStartSessionNumber(classId: number, startSessionNumber: unknown) {
  await ensureEnrollmentSchema();
  const maxSession = Number((await row<{maxSession:number}>("SELECT COALESCE(MAX(session_number),0) AS maxSession FROM class_program_sessions WHERE class_id=?",[classId]))?.maxSession ?? 0);
  const start = Number.isFinite(Number(startSessionNumber)) && Number(startSessionNumber) > 0 ? Math.floor(Number(startSessionNumber)) : 1;
  const normalized = maxSession > 0 ? Math.min(Math.max(1, start), maxSession) : Math.max(1, start);
  return normalized;
}

async function enrollStudent(classId: number, studentId: number, startSessionNumber: unknown = 1) {
  const start = await normalizeStartSessionNumber(classId, startSessionNumber);
  await execute("INSERT INTO student_enrollments (student_id,class_id,status,start_session_number) VALUES (?,?, 'active',?) ON DUPLICATE KEY UPDATE status='active',start_session_number=VALUES(start_session_number)",[studentId,classId,start]);
}

async function nextStudentCode() { return nextCode("student_code_sequence", "HV"); }
async function nextEmployeeCode() { return nextCode("employee_code_sequence", "NV"); }

async function dashboard(access: CenterAccess) {
  const today = dateInVietnam();
  const [students, employees, classes, attendance, recentStudents, activeClasses] = await Promise.all([
    row("SELECT COUNT(*) AS count FROM students WHERE status='active'"),
    row("SELECT COUNT(*) AS count FROM employees WHERE status='active'"),
    row("SELECT COUNT(*) AS count FROM center_classes WHERE status='active'"),
    row("SELECT COALESCE(SUM(status='present'),0) AS present,COALESCE(SUM(status='absent'),0) AS absent,COALESCE(SUM(late_minutes),0) AS lateMinutes FROM staff_attendance WHERE work_date=?", [today]),
    rows("SELECT s.id,s.code,s.full_name AS fullName,s.phone,s.status,GROUP_CONCAT(c.name SEPARATOR ', ') AS classNames FROM students s LEFT JOIN student_enrollments se ON se.student_id=s.id AND se.status='active' LEFT JOIN center_classes c ON c.id=se.class_id GROUP BY s.id ORDER BY s.id DESC LIMIT 6"),
    rows("SELECT c.id,c.code,c.name,c.course_name AS courseName,c.schedule,c.start_time AS startTime,c.end_time AS endTime,c.room,e.full_name AS teacherName,(SELECT COUNT(*) FROM student_enrollments se WHERE se.class_id=c.id AND se.status='active') AS studentCount,c.capacity FROM center_classes c LEFT JOIN employees e ON e.id=c.teacher_id WHERE c.status='active' ORDER BY c.id DESC LIMIT 5"),
  ]);
  return json({ summary: { students: students?.count ?? 0, employees: employees?.count ?? 0, classes: classes?.count ?? 0, present: attendance?.present ?? 0, absent: attendance?.absent ?? 0, lateMinutes: attendance?.lateMinutes ?? 0 }, recentStudents, activeClasses, today });
}

async function restoreTuitionRollback(connection: Awaited<ReturnType<import("mysql2/promise").Pool["getConnection"]>>, id: number) {
  const code = `PT-${String(id).padStart(6, "0")}`;
  const discountNote = `Còn lại sau giảm giá, từ phiếu ${code}`;
  const balanceNote = `Còn lại từ phiếu ${code}`;
  await connection.execute("UPDATE student_admissions SET tuition_record_id=? WHERE tuition_record_id IN (SELECT id FROM (SELECT id FROM tuition_records WHERE status='unpaid' AND note IN (?,?)) AS remainder)", [id, discountNote, balanceNote]);
  await connection.execute("DELETE FROM tuition_payments WHERE tuition_record_id IN (SELECT id FROM (SELECT id FROM tuition_records WHERE status='unpaid' AND note IN (?,?)) AS remainder)", [discountNote, balanceNote]);
  await connection.execute("DELETE FROM tuition_records WHERE status='unpaid' AND note IN (?,?)", [discountNote, balanceNote]);
  await connection.execute("DELETE FROM tuition_payments WHERE tuition_record_id=?", [id]);
  await connection.execute("UPDATE tuition_records SET status='unpaid',paid_at=NULL,paid_by=NULL,paid_by_name=NULL WHERE id=?", [id]);
}

async function attachActiveEnrollments<T extends { id: number }>(students: T[]) {
  if (!students.length) return students.map(student => ({ ...student, activeEnrollments: [] as Array<{ classId: number; className: string; classCode: string; startSessionNumber: number }> }));
  const enrollmentRows = await rows<{ studentId: number; classId: number; className: string; classCode: string; startSessionNumber: number }>(
    `SELECT se.student_id AS studentId,se.class_id AS classId,c.name AS className,c.code AS classCode,COALESCE(se.start_session_number,1) AS startSessionNumber FROM student_enrollments se JOIN center_classes c ON c.id=se.class_id WHERE se.status='active' AND se.student_id IN (${students.map(() => "?").join(",")}) ORDER BY c.name`,
    students.map(student => student.id),
  );
  const map = new Map<number, Array<{ classId: number; className: string; classCode: string; startSessionNumber: number }>>();
  for (const item of enrollmentRows) {
    const studentId = Number(item.studentId);
    const next = { classId: Number(item.classId), className: String(item.className), classCode: String(item.classCode), startSessionNumber: Number(item.startSessionNumber) || 1 };
    map.set(studentId, [...(map.get(studentId) ?? []), next]);
  }
  return students.map(student => ({ ...student, activeEnrollments: map.get(Number(student.id)) ?? [] }));
}

async function studentsApi(access: CenterAccess, method: string, body: Body) {
  if (method === "GET") {
    const result = access.role === "teacher"
      ? await rows("SELECT s.id,s.code,s.full_name AS fullName,s.phone,s.guardian_name AS guardianName,s.guardian_phone AS guardianPhone,s.status,s.note,GROUP_CONCAT(c.name SEPARATOR ', ') AS classNames,MAX(c.id) AS classId,COALESCE(MAX(se.start_session_number),1) AS startSessionNumber FROM students s JOIN student_enrollments se ON se.student_id=s.id AND se.status='active' JOIN center_classes c ON c.id=se.class_id WHERE c.teacher_id=? GROUP BY s.id ORDER BY s.full_name", [access.employeeId])
      : await rows("SELECT s.id,s.code,s.full_name AS fullName,s.phone,s.guardian_name AS guardianName,s.guardian_phone AS guardianPhone,s.status,s.note,GROUP_CONCAT(c.name SEPARATOR ', ') AS classNames,MAX(c.id) AS classId,COALESCE(MAX(se.start_session_number),1) AS startSessionNumber FROM students s LEFT JOIN student_enrollments se ON se.student_id=s.id AND se.status='active' LEFT JOIN center_classes c ON c.id=se.class_id GROUP BY s.id ORDER BY CASE s.status WHEN 'active' THEN 0 ELSE 1 END,s.full_name");
    return json({ students: await attachActiveEnrollments(result as Array<{ id: number }>) });
  }
  if (!hasPermission(access,"students.manage")) return fail("Bạn không có quyền sửa hồ sơ học viên.", 403);
  if (method === "DELETE") {
    if (access.role !== "admin") return fail("Chỉ Admin được xóa học viên.", 403);
    const id = num(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu mã học viên.");
    const student = await row("SELECT id FROM students WHERE id=?", [id]);
    if (!student) return fail("Không tìm thấy học viên.", 404);
    const history = await row<{tuitionCount:number;bookSaleCount:number}>("SELECT (SELECT COUNT(*) FROM tuition_records WHERE student_id=?) AS tuitionCount,(SELECT COUNT(*) FROM book_sales WHERE student_id=?) AS bookSaleCount", [id,id]);
    if (Number(history?.tuitionCount ?? 0) > 0 || Number(history?.bookSaleCount ?? 0) > 0) return fail("Không thể xóa vì học viên đã có hóa đơn thu tiền hoặc hóa đơn bán sách.", 409);
    await transaction(async (connection) => {
      await connection.execute("DELETE FROM student_session_reviews WHERE student_id=?", [id]);
      await connection.execute("DELETE FROM student_admissions WHERE student_id=?", [id]);
      await connection.execute("DELETE FROM student_enrollments WHERE student_id=?", [id]);
      await connection.execute("DELETE FROM students WHERE id=?", [id]);
    });
    return json({ ok: true });
  }
  const name = text(body.fullName);
  if (!name) return fail("Vui lòng nhập họ tên học viên.");
  if (method === "POST") {
    const code = await nextStudentCode();
    const result = await execute("INSERT INTO students (code,full_name,phone,guardian_name,guardian_phone,status,note) VALUES (?,?,?,?,?,'active',?)", [code,name,text(body.phone),text(body.guardianName),text(body.guardianPhone),text(body.note)]);
    const classId = num(body.classId);
    if (classId > 0) await enrollStudent(classId, Number(result.insertId), body.startSessionNumber);
    return json({ id: result.insertId, code, fullName: name }, 201);
  }
  if (method === "PATCH") {
    const id = num(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu mã học viên.");
    if (body.action === "complete_enrollment") {
      const classId = num(body.classId);
      if (!Number.isSafeInteger(classId) || classId < 1) return fail("Vui lòng chọn lớp cần kết thúc.");
      const updated = await execute("UPDATE student_enrollments SET status='completed' WHERE student_id=? AND class_id=? AND status='active'", [id, classId]);
      if (!updated.affectedRows) return fail("Học viên không còn đang học lớp này.", 404);
      return json({ ok: true });
    }
    if (body.action === "add_enrollment") {
      const classId = num(body.classId);
      if (!Number.isSafeInteger(classId) || classId < 1) return fail("Vui lòng chọn lớp học.");
      if (!await row("SELECT id FROM students WHERE id=? LIMIT 1", [id])) return fail("Không tìm thấy học viên.", 404);
      await enrollStudent(classId, id, body.startSessionNumber);
      return json({ ok: true });
    }
    if (!name) return fail("Vui lòng nhập họ tên học viên.");
    await transaction(async (connection) => {
      await connection.execute("UPDATE students SET full_name=?,phone=?,guardian_name=?,guardian_phone=?,status=?,note=? WHERE id=?", [name,text(body.phone),text(body.guardianName),text(body.guardianPhone),body.status === "inactive" ? "inactive" : "active",text(body.note),id]);
      if (body.classId !== undefined) {
        const classId = num(body.classId);
        const addOnly = body.enrollmentAction === "add";
        if (!addOnly) await connection.execute("UPDATE student_enrollments SET status='completed' WHERE student_id=? AND status='active'", [id]);
        if (classId > 0) {
          const start = await normalizeStartSessionNumber(classId, body.startSessionNumber);
          await connection.execute("INSERT INTO student_enrollments (student_id,class_id,status,start_session_number) VALUES (?,?, 'active',?) ON DUPLICATE KEY UPDATE status='active',start_session_number=VALUES(start_session_number)", [id, classId, start]);
        }
      }
    });
    return json({ ok: true });
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

async function employeesApi(access: CenterAccess, method: string, body: Body) {
  if (method === "GET") return json({ employees: await rows(hasPermission(access,"employees.manage") ? "SELECT id,code,full_name AS fullName,phone,position,specialty,status FROM employees ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,full_name" : "SELECT id,full_name AS fullName,position,status FROM employees WHERE status='active' ORDER BY full_name") });
  if (!hasPermission(access,"employees.manage")) return fail("Bạn không có quyền quản lý nhân sự.", 403);
  const name = text(body.fullName);
  if (!name) return fail("Vui lòng nhập họ tên nhân sự.");
  if (method === "POST") {
    const code = await nextEmployeeCode();
    const result = await execute("INSERT INTO employees (code,full_name,phone,position,specialty,status) VALUES (?,?,?,?,?,'active')", [code,name,text(body.phone),text(body.position),text(body.specialty)]);
    return json({ id: result.insertId, code, fullName: name }, 201);
  }
  if (method === "PATCH") {
    const id = num(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu mã hoặc họ tên nhân sự.");
    await execute("UPDATE employees SET full_name=?,phone=?,position=?,specialty=?,status=? WHERE id=?", [name,text(body.phone),text(body.position),text(body.specialty),body.status === "inactive" ? "inactive" : "active",id]);
    return json({ ok: true });
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

async function coursesApi(access: CenterAccess, method: string, body: Body) {
  if (method === "GET") {
    await ensureEntranceTestSchema();
    return json({ courses: await rows("SELECT id,name,category,duration_months AS durationMonths,billing_unit AS billingUnit,lesson_count AS lessonCount,tuition,status,entrance_exam_id AS entranceExamId FROM courses ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,name") });
  }
  if (!hasPermission(access,"courses.manage")) return fail("Bạn không có quyền sửa khóa học.", 403);
  await ensureEntranceTestSchema();
  const id = num(body.id), name = text(body.name), duration = num(body.durationMonths), lessonCount=num(body.lessonCount??0), tuition = num(body.tuition), billingUnit=body.billingUnit==="session"?"session":"month";
  if (!name || !Number.isSafeInteger(duration) || duration < 1 || !Number.isSafeInteger(tuition) || tuition < 0) return fail("Vui lòng nhập tên khóa học, học phí hợp lệ và thời lượng từ 1 tháng.");
  if (method === "POST") {
    const entranceExamId = num(body.entranceExamId);
    const result = await execute("INSERT INTO courses (name,category,duration_months,billing_unit,lesson_count,tuition,status,entrance_exam_id) VALUES (?,?,?,?,?,?,'active',?)", [name,text(body.category,"Tin học"),duration,billingUnit,lessonCount,tuition,entranceExamId > 0 ? entranceExamId : null]);
    return json({ id: result.insertId }, 201);
  }
  if (method === "PATCH") {
    if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu thông tin khóa học.");
    const entranceExamId = num(body.entranceExamId);
    await execute("UPDATE courses SET name=?,category=?,duration_months=?,billing_unit=?,lesson_count=?,tuition=?,status=?,entrance_exam_id=? WHERE id=?", [name,text(body.category,"Tin học"),duration,billingUnit,lessonCount,tuition,body.status === "inactive" ? "inactive" : "active",entranceExamId > 0 ? entranceExamId : null,id]);
    return json({ ok: true });
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

async function classesApi(access: CenterAccess, method: string, body: Body) {
  const select = "SELECT c.id,c.code,c.name,c.course_name AS courseName,c.teacher_id AS teacherId,e.full_name AS teacherName,c.care_employee_id AS careEmployeeId,care.full_name AS careEmployeeName,c.room,c.schedule,(SELECT MIN(s.lesson_date) FROM class_program_sessions s WHERE s.class_id=c.id) AS startDate,c.start_time AS startTime,c.end_time AS endTime,c.capacity,c.status,(SELECT COUNT(*) FROM student_enrollments se WHERE se.class_id=c.id AND se.status='active') AS studentCount FROM center_classes c LEFT JOIN employees e ON e.id=c.teacher_id LEFT JOIN employees care ON care.id=c.care_employee_id";
  if (method === "GET") {
    const result = access.role === "teacher"
      ? await rows(`${select} WHERE c.teacher_id=? ORDER BY c.name`, [access.employeeId])
      : await rows(`${select} ORDER BY CASE c.status WHEN 'active' THEN 0 ELSE 1 END,c.name`);
    return json({ classes: result });
  }
  if (!hasPermission(access,"classes.manage")) return fail("Bạn không có quyền sửa lớp học.", 403);
  const id = num(body.id), name = text(body.name), courseName = text(body.courseName);
  if (!name || !courseName) return fail("Vui lòng nhập tên lớp và khóa học.");
  const teacherId = num(body.teacherId) || null;
  const careEmployeeId=num(body.careEmployeeId)||null;
  const hasScheduleInput=Array.isArray(body.scheduleDays);
  const requestedDays=hasScheduleInput?(body.scheduleDays as unknown[]).map(Number):[];
  const legacySchedule=text(body.schedule);
  const weekdayNumbers=[...new Set(hasScheduleInput?requestedDays:Object.keys(weekdayLabels).map(Number).filter(day=>legacySchedule.includes(weekdayLabels[day])))].filter(day=>Number.isInteger(day)&&day>=1&&day<=7).sort((a,b)=>a-b);
  const startDate=text(body.startDate),startTime=text(body.startTime),endTime=text(body.endTime);
  const scheduling=method==="POST"||hasScheduleInput;
  if(scheduling&&(!validDate(startDate)||weekdayNumbers.length===0||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(startTime)||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(endTime)||startTime>=endTime))return fail("Hãy chọn ngày bắt đầu, ít nhất một thứ học và khung giờ hợp lệ.");
  const schedule=weekdayNumbers.length?weekdayNumbers.map(day=>weekdayLabels[day]).join(", "):legacySchedule;
  const values = [name,courseName,teacherId,careEmployeeId,text(body.room),schedule,startTime,endTime,Math.max(1,num(body.capacity) || 15)];
  let sessionCount=0,generatedDates:string[]=[];
  if(scheduling){
    const course=await row<{lessonCount:number;durationMonths:number}>("SELECT lesson_count AS lessonCount,duration_months AS durationMonths FROM courses WHERE LOWER(TRIM(name))=LOWER(TRIM(?)) LIMIT 1",[courseName]);
    sessionCount=num(body.sessionCount)||Number(course?.lessonCount)||0;
    if(!sessionCount&&course?.durationMonths)sessionCount=Number(course.durationMonths)*4*weekdayNumbers.length;
    if(!Number.isSafeInteger(sessionCount)||sessionCount<1||sessionCount>500)return fail("Số buổi học phải từ 1 đến 500. Hãy cấu hình số buổi cho khóa học hoặc nhập số buổi cần xếp.");
    generatedDates=generateClassDates(startDate,weekdayNumbers,sessionCount);
    if(generatedDates.length!==sessionCount)return fail("Không thể tạo đủ lịch học từ ngày bắt đầu đã chọn.");
  }
  if (method === "POST") {
    const code = text(body.code, `LH-${String(Date.now()).slice(-6)}`);
    const created=await transaction(async connection=>{
      const [result]=await connection.execute("INSERT INTO center_classes (name,course_name,teacher_id,care_employee_id,room,schedule,start_time,end_time,capacity,code,status) VALUES (?,?,?,?,?,?,?,?,?,?,'active')",[...values,code]);
      const classId=Number((result as {insertId:number}).insertId);
      for(let index=0;index<generatedDates.length;index++)await connection.execute("INSERT INTO class_program_sessions (class_id,session_number,title,content,lesson_date) VALUES (?,?,?,'',?)",[classId,index+1,`Buổi ${index+1}`,generatedDates[index]]);
      return {id:classId,code,name,sessions:generatedDates.length};
    });
    return json(created, 201);
  }
  if (method === "PATCH") {
    if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu thông tin lớp học.");
    if(scheduling&&generatedDates.length){
      const existing=await rows<{id:number;sessionNumber:number}>("SELECT id,session_number AS sessionNumber FROM class_program_sessions WHERE class_id=? ORDER BY session_number",[id]);
      if(!existing.length)for(let index=0;index<generatedDates.length;index++)await execute("INSERT INTO class_program_sessions (class_id,session_number,title,content,lesson_date) VALUES (?,?,?,'',?)",[id,index+1,`Buổi ${index+1}`,generatedDates[index]]);
    }
    await execute("UPDATE center_classes SET name=?,course_name=?,teacher_id=?,care_employee_id=?,room=?,schedule=?,start_time=?,end_time=?,capacity=?,status=? WHERE id=?", [...values,body.status === "inactive" ? "inactive" : "active",id]);
    return json({ ok: true });
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

async function ensureAttendanceApprovals() {
  await execute("CREATE TABLE IF NOT EXISTS staff_attendance_month_approvals (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, work_month CHAR(7) NOT NULL, approved_by VARCHAR(320) NOT NULL, approved_by_name VARCHAR(255) NOT NULL DEFAULT '', approved_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY work_month (work_month))");
}

async function attendanceApi(access: CenterAccess, method: string, body: Body, url: URL) {
  await ensureAttendanceApprovals();
  if (method === "GET") {
    const date = url.searchParams.get("date") || dateInVietnam();
    const shift = text(url.searchParams.get("shift"), "Ca chính") || "Ca chính";
    if (!validDate(date)) return fail("Ngày chấm công không hợp lệ.");
    const scheduled = shift === "Theo lịch phân công";
    const scheduleFields = scheduled ? ", (SELECT MIN(w.start_time) FROM work_assignments w WHERE w.employee_id=e.id AND w.work_date=?) AS scheduledStart, (SELECT MAX(w.end_time) FROM work_assignments w WHERE w.employee_id=e.id AND w.work_date=?) AS scheduledEnd, (SELECT GROUP_CONCAT(DISTINCT w.assignment_type ORDER BY w.assignment_type SEPARATOR ',') FROM work_assignments w WHERE w.employee_id=e.id AND w.work_date=?) AS scheduledTypes" : "";
    const sql = `SELECT e.id AS employeeId,e.code,e.full_name AS fullName,e.position,a.status,a.late_minutes AS lateMinutes,a.note,a.recorded_by_name AS recordedByName${scheduleFields} FROM employees e LEFT JOIN staff_attendance a ON a.employee_id=e.id AND a.work_date=? AND a.shift_name=? WHERE e.status='active'`;
    const params: (string|number)[] = scheduled ? [date,date,date,date,shift] : [date,shift];
    const entries = access.role === "teacher"
      ? await rows(`${sql}${scheduled ? " AND EXISTS (SELECT 1 FROM work_assignments wa WHERE wa.employee_id=e.id AND wa.work_date=?)" : ""} AND e.id=? ORDER BY e.full_name`, [...params,...(scheduled ? [date] : []),access.employeeId])
      : await rows(`${sql}${scheduled ? " AND EXISTS (SELECT 1 FROM work_assignments wa WHERE wa.employee_id=e.id AND wa.work_date=?)" : ""} ORDER BY e.full_name`, [...params,...(scheduled ? [date] : [])]);
    const month = date.slice(0, 7);
    const approval = await row<{approvedByName:string;approvedAt:string}>("SELECT approved_by_name AS approvedByName, approved_at AS approvedAt FROM staff_attendance_month_approvals WHERE work_month=?", [month]);
    return json({ entries, date, shift, month, approved: Boolean(approval), approvedByName: approval?.approvedByName ?? "", approvedAt: approval?.approvedAt ?? null });
  }
  const date = text(body.date), shift = text(body.shift, "Ca chính") || "Ca chính";
  const month = /^\d{4}-\d{2}$/.test(text(body.month)) ? text(body.month) : date.slice(0, 7);
  if (body.action === "approve") {
    if (!/^\d{4}-\d{2}$/.test(month)) return fail("Tháng chấm công không hợp lệ.");
    if (access.role !== "admin" && access.role !== "manager") return fail("Chỉ Admin và Quản lý được duyệt chấm công.", 403);
    if (month > dateInVietnam().slice(0, 7)) return fail("Không duyệt tháng trong tương lai.", 409);
    const approval = await row("SELECT id FROM staff_attendance_month_approvals WHERE work_month=?", [month]);
    if (approval) return fail("Tháng này đã được duyệt.", 409);
    const marked = await row<{count:number}>("SELECT COUNT(*) AS count FROM staff_attendance WHERE DATE_FORMAT(work_date,'%Y-%m')=?", [month]);
    if (Number(marked?.count ?? 0) < 1) return fail("Tháng này chưa có chấm công để duyệt.");
    await execute("INSERT INTO staff_attendance_month_approvals (work_month,approved_by,approved_by_name) VALUES (?,?,?)", [month, access.user.email, access.user.displayName]);
    return json({ ok: true });
  }
  if (!validDate(date)) return fail("Ngày chấm công không hợp lệ.");
  if (date > dateInVietnam()) return fail("Không chấm công cho ngày tương lai.", 409);
  const approval = await row("SELECT id FROM staff_attendance_month_approvals WHERE work_month=?", [date.slice(0, 7)]);
  if (!hasPermission(access,"attendance.manage")) return fail("Bạn không có quyền ghi chấm công.", 403);
  if (approval) return fail("Tháng này đã duyệt, không thể sửa chấm công.", 409);
  const entries = Array.isArray(body.entries) ? body.entries as Body[] : null;
  if (!entries) return fail("Ngày hoặc danh sách chấm công không hợp lệ.");
  if (shift === "Theo lịch phân công") {
    for (const entry of entries) if (num(entry.employeeId) && !await row("SELECT id FROM work_assignments WHERE employee_id=? AND work_date=? LIMIT 1",[num(entry.employeeId),date])) return fail("Chỉ chấm công cho nhân viên có lịch phân công trong ngày này.",409);
  }
  const now = new Date();
  await transaction(async (connection) => {
    for (const entry of entries) {
      const employeeId = num(entry.employeeId);
      if (!employeeId || (entry.status !== "present" && entry.status !== "absent")) continue;
      const status = entry.status;
      const lateMinutes = status === "present" ? Math.min(1440,Math.max(0,Math.floor(num(entry.lateMinutes) || 0))) : 0;
      await connection.execute("INSERT INTO staff_attendance (employee_id,work_date,shift_name,status,late_minutes,note,recorded_by,recorded_by_name,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),late_minutes=VALUES(late_minutes),note=VALUES(note),recorded_by=VALUES(recorded_by),recorded_by_name=VALUES(recorded_by_name),updated_at=CURRENT_TIMESTAMP", [employeeId,date,shift,status,lateMinutes,text(entry.note).slice(0,500),access.user.email,access.user.displayName,now]);
    }
  });
  return json({ ok: true, saved: entries.length });
}

async function attendanceReport(access: CenterAccess, url: URL) {
  const month = url.searchParams.get("month") || dateInVietnam().slice(0,7);
  if (!/^\d{4}-\d{2}$/.test(month)) return fail("Tháng báo cáo không hợp lệ.");
  const employeeId = Number(url.searchParams.get("employeeId") || 0);
  if (employeeId > 0) {
    if (access.role === "teacher" && employeeId !== access.employeeId) return fail("Bạn chỉ xem được chấm công của mình.", 403);
    const employee = await row<{fullName:string;code:string;position:string}>("SELECT full_name AS fullName, code, position FROM employees WHERE id=?", [employeeId]);
    if (!employee) return fail("Không tìm thấy nhân sự.", 404);
    const days = await rows<{workDate:string;shiftName:string;status:string;lateMinutes:number;note:string}>("SELECT DATE_FORMAT(work_date,'%Y-%m-%d') AS workDate, shift_name AS shiftName, status, late_minutes AS lateMinutes, note FROM staff_attendance WHERE employee_id=? AND DATE_FORMAT(work_date,'%Y-%m')=? ORDER BY work_date, shift_name", [employeeId, month]);
    const shifts = await rows<{workDate:string;startTime:string;endTime:string;assignmentType:string;assignmentTypeName:string}>("SELECT DATE_FORMAT(w.work_date,'%Y-%m-%d') AS workDate, TIME_FORMAT(w.start_time,'%H:%i') AS startTime, TIME_FORMAT(w.end_time,'%H:%i') AS endTime, w.assignment_type AS assignmentType, COALESCE(t.name, w.assignment_type) AS assignmentTypeName FROM work_assignments w LEFT JOIN work_types t ON t.code=w.assignment_type WHERE w.employee_id=? AND DATE_FORMAT(w.work_date,'%Y-%m')=? ORDER BY w.work_date, w.start_time", [employeeId, month]);
    return json({ month, employee, days, shifts });
  }
  const sql = "SELECT e.id AS employeeId,e.code,e.full_name AS fullName,e.position,COUNT(DISTINCT CASE WHEN a.status='present' THEN a.work_date END) AS presentDays,COUNT(DISTINCT CASE WHEN a.status='absent' THEN a.work_date END) AS absentDays,SUM(CASE WHEN a.status='present' AND a.late_minutes>0 THEN 1 ELSE 0 END) AS lateCount,SUM(CASE WHEN a.status='present' THEN a.late_minutes ELSE 0 END) AS lateMinutes FROM employees e LEFT JOIN staff_attendance a ON a.employee_id=e.id AND DATE_FORMAT(a.work_date,'%Y-%m')=?";
  const hoursSql = "SELECT w.employee_id AS employeeId,w.assignment_type AS assignmentType,SUM(TIMESTAMPDIFF(MINUTE,w.start_time,w.end_time)) AS minutes FROM work_assignments w JOIN staff_attendance a ON a.employee_id=w.employee_id AND a.work_date=w.work_date AND a.status='present' WHERE DATE_FORMAT(w.work_date,'%Y-%m')=?";
  const [employees, hours] = access.role === "teacher"
    ? await Promise.all([
      rows(`${sql} WHERE e.id=? GROUP BY e.id ORDER BY e.full_name`, [month,access.employeeId]),
      rows(`${hoursSql} AND w.employee_id=? GROUP BY w.employee_id,w.assignment_type`, [month,access.employeeId]),
    ])
    : await Promise.all([
      rows(`${sql} GROUP BY e.id ORDER BY e.full_name`, [month]),
      rows(`${hoursSql} GROUP BY w.employee_id,w.assignment_type`, [month]),
    ]);
  const byEmployee = new Map<number, Record<string, number>>();
  for (const row of hours as Array<{employeeId:number;assignmentType:string;minutes:number}>) {
    const current = byEmployee.get(Number(row.employeeId)) ?? {};
    current[row.assignmentType] = Number(row.minutes) || 0;
    byEmployee.set(Number(row.employeeId), current);
  }
  const typeRows = await rows<{code:string;name:string}>("SELECT code, name FROM work_types ORDER BY id");
  const typeName = new Map(typeRows.map(item => [item.code, item.name]));
  const order = ["consulting","assistant","lead_teacher"];
  for (const item of typeRows) if (!order.includes(item.code)) order.push(item.code);
  for (const bucket of byEmployee.values()) for (const code of Object.keys(bucket)) if (!order.includes(code)) order.push(code);
  const report = (employees as Array<Record<string, unknown>>).map(employee => {
    const minutes = byEmployee.get(Number(employee.employeeId)) ?? {};
    const late = Number(employee.lateMinutes) || 0;
    const remaining = {...minutes};
    let deduct = late;
    for (const type of order) {
      const used = Math.min(deduct, remaining[type] ?? 0);
      remaining[type] = (remaining[type] ?? 0) - used;
      deduct -= used;
    }
    const hoursOf = (type: string) => Math.round(((remaining[type] ?? 0) / 60) * 100) / 100;
    const typeHours = order.map(code => ({ code, name: typeName.get(code) || code, hours: hoursOf(code) }));
    const workedMinutes = order.reduce((sum, type) => sum + (remaining[type] ?? 0), 0);
    return {...employee, consultingHours: hoursOf("consulting"), assistantHours: hoursOf("assistant"), leadTeacherHours: hoursOf("lead_teacher"), typeHours, workedHours: Math.round((workedMinutes / 60) * 100) / 100};
  });
  return json({ month, employees: report });
}

async function usersApi(access: CenterAccess, method: string, body: Body) {
  if (access.role !== "admin") return fail("Chỉ Admin được quản lý tài khoản.",403);
  if (method === "GET") return json({ users: await rows("SELECT cu.id,cu.email,cu.full_name AS fullName,cu.role,cu.employee_id AS employeeId,e.full_name AS employeeName,cu.status,cu.created_at AS createdAt FROM center_users cu LEFT JOIN employees e ON e.id=cu.employee_id ORDER BY CASE cu.role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 WHEN 'cashier' THEN 2 ELSE 3 END,cu.full_name,cu.email") });
  const known = new Set([...builtinRoles, ...(await rows<{role:string}>("SELECT role FROM center_role_permissions")).map(item => item.role)]);
  const validRole = (value: unknown): value is string => known.has(String(value));
  if (method === "POST") {
    const email = text(body.email).toLowerCase(), fullName = text(body.fullName), role = validRole(body.role) ? body.role : "manager";
    const employeeId = role === "teacher" ? num(body.employeeId) : 0;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Vui lòng nhập địa chỉ email hợp lệ.");
    if (role === "teacher" && (!Number.isSafeInteger(employeeId) || !employeeId)) return fail("Hãy liên kết tài khoản giáo viên với hồ sơ nhân sự.");
    if (employeeId && !await row("SELECT id FROM employees WHERE id=? LIMIT 1", [employeeId])) return fail("Không tìm thấy hồ sơ nhân sự đã chọn.");
    if (await row("SELECT id FROM center_users WHERE email=? LIMIT 1", [email])) return fail("Email này đã có trong danh sách.", 409);
    if (employeeId && await row("SELECT id FROM center_users WHERE employee_id=? LIMIT 1", [employeeId])) return fail("Hồ sơ nhân sự này đã được liên kết với tài khoản khác.", 409);
    await execute("INSERT INTO center_users (email,full_name,role,employee_id,status) VALUES (?,?,?,?,'active')", [email,fullName || email,role,employeeId || null]);
    return json({ ok: true }, 201);
  }
  if (method === "PATCH") {
    const id = num(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail("Tài khoản không hợp lệ.");
    const current = await row("SELECT id,email,full_name AS fullName,role,employee_id AS employeeId,status FROM center_users WHERE id=? LIMIT 1", [id]);
    if (!current) return fail("Không tìm thấy tài khoản.", 404);
    const role = validRole(body.role) ? body.role : current.role as CenterRole;
    const employeeId = role === "teacher" ? num(body.employeeId ?? current.employeeId) : 0;
    if (role === "teacher" && (!Number.isSafeInteger(employeeId) || !employeeId)) return fail("Hãy liên kết tài khoản giáo viên với hồ sơ nhân sự.");
    if (employeeId && await row("SELECT id FROM center_users WHERE employee_id=? AND id<>? LIMIT 1", [employeeId,id])) return fail("Hồ sơ nhân sự này đã được liên kết với tài khoản khác.", 409);
    const status = body.status === "active" || body.status === "inactive" ? body.status : current.status;
    const fullName = body.fullName === undefined ? String(current.fullName) : text(body.fullName);
    if (String(current.email).toLowerCase() === access.user.email && (role !== "admin" || status !== "active")) return fail("Bạn không thể tự hạ quyền hoặc khóa tài khoản đang đăng nhập.");
    if (current.role === "admin" && (role !== "admin" || status !== "active")) {
      const count = await row<{ count: number }>("SELECT COUNT(*) AS count FROM center_users WHERE role='admin' AND status='active'");
      if (Number(count?.count ?? 0) <= 1) return fail("Không thể khóa hoặc hạ quyền quản trị viên cuối cùng.");
    }
    await execute("UPDATE center_users SET full_name=?,role=?,employee_id=?,status=? WHERE id=?", [fullName || current.email,role,employeeId || null,status,id]);
    return json({ ok: true });
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

const builtinRoles = ["admin","manager","cashier","teacher"] as const;
function roleSlug(name: string) {
  const base = name.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/đ/g,"d").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,24);
  return base || `vai-tro-${Date.now().toString(36)}`;
}
async function ensureRoleNameColumn() {
  const column = await row("SHOW COLUMNS FROM center_role_permissions LIKE 'name'");
  if (!column) await execute("ALTER TABLE center_role_permissions ADD COLUMN name VARCHAR(80) NOT NULL DEFAULT ''");
}
async function permissionsApi(access: CenterAccess, method: string, body: Body) {
  if (access.role !== "admin") return fail("Chỉ Admin được cấu hình quyền theo vai trò.",403);
  await ensureRoleNameColumn();
  const configured = await rows<{role:string;name:string;permissionsJson:string|PermissionKey[]}>("SELECT role,name,permissions_json AS permissionsJson FROM center_role_permissions");
  const byRole = new Map(configured.map(item => [item.role, item]));
  const custom = configured.filter(item => !builtinRoles.includes(item.role as typeof builtinRoles[number]) && item.name);
  const roles = [...builtinRoles, ...custom.map(item => item.role)];
  if (method === "GET") {
    return json({roles:roles.map(role => {
      const saved = byRole.get(role);
      const parsed = typeof saved?.permissionsJson === "string" ? JSON.parse(saved.permissionsJson) : saved?.permissionsJson;
      const fallback = defaultRolePermissions[role as keyof typeof defaultRolePermissions] ?? [];
      return {role, name: roleNames[role as keyof typeof roleNames] || saved?.name || role, permissions: role==="admin" ? defaultRolePermissions.admin : normalizePermissions(parsed, fallback)};
    })});
  }
  if (method === "POST" && body.action === "create") {
    const name = text(body.name);
    if (name.length < 2) return fail("Hãy nhập tên vai trò.");
    let role = roleSlug(name);
    let n = 2;
    while (roles.includes(role)) role = `${roleSlug(name).slice(0,28)}-${n++}`;
    await execute("INSERT INTO center_role_permissions (role,name,permissions_json) VALUES (?,?,?)",[role,name,JSON.stringify([])]);
    return json({ok:true,role,name,permissions:[]},201);
  }
  if (method === "POST") {
    const role = text(body.role);
    if (!roles.includes(role)) return fail("Vai trò không hợp lệ.");
    if (role === "admin") return fail("Vai trò Admin luôn có toàn quyền.");
    const permissions = normalizePermissions(body.permissions);
    const name = byRole.get(role)?.name || roleNames[role as keyof typeof roleNames] || role;
    await execute("INSERT INTO center_role_permissions (role,name,permissions_json) VALUES (?,?,?) ON DUPLICATE KEY UPDATE permissions_json=VALUES(permissions_json),updated_at=CURRENT_TIMESTAMP",[role,name,JSON.stringify(permissions)]);
    return json({ok:true,role,permissions});
  }
  return fail("Phương thức không được hỗ trợ.",405);
}

function requiredPermission(resource:string,method:string,body:Body):PermissionKey|null {
  if(resource==="permissions")return "users.manage";
  if(resource==="users")return "users.manage";
  if(resource==="dashboard")return "dashboard.view";
  if(resource==="students")return method==="GET"?"students.view":"students.manage";
  if(resource==="employees")return method==="GET"?"employees.view":"employees.manage";
  if(resource==="classes")return method==="GET"?"classes.view":"classes.manage";
  if(resource==="courses")return method==="GET"?"courses.view":"courses.manage";
  if(resource==="attendance/report")return "attendance.report";
  if(resource==="attendance")return method==="GET"?"attendance.view":body.action==="approve"?"attendance.view":"attendance.manage";
  if(resource==="tuition")return method==="GET"?"tuition.view":"tuition.manage";
  if (resource === "admissions") {
    if (method === "GET" || (method === "PATCH" && body.action === "assign_class")) return null;
    return "reception.manage";
  }
  if(resource==="class-program")return method==="GET"?"program.view":"program.manage";
  if(resource==="class-roll")return method==="GET"?"program.view":"program.manage";
  if(resource==="books")return method==="GET"?"books.view":(method==="POST"&&body.action==="sell")||(method==="PATCH"&&body.action==="update_sale")?"books.sell":method==="DELETE"?"books.manage":"books.manage";
  if(resource==="supplies")return method==="GET"?"supplies.view":body.action==="receive"?"supplies.receive":body.action==="issue"?"supplies.issue":"supplies.manage";
  if(resource==="reports/revenue")return "revenue.view";
  if(resource==="reports/admissions")return "reception.view";
  if(resource==="entrance-exams")return method==="GET"?"entrance_exam.view":"entrance_exam.manage";
  if(resource==="entrance-tests")return method==="GET"?"entrance_test.view":"entrance_test.manage";
  if(resource==="work-assignments")return method==="GET"?"work_schedule.view":body.action==="create_type"?"work_types.manage":"work_schedule.manage";
  return null;
}

async function tuitionApi(access: CenterAccess, method: string, body: Body) {
  if (!hasPermission(access,method==="GET"?"tuition.view":"tuition.manage")) return fail("Bạn không có quyền quản lý học phí.", 403);
  await execute("CREATE TABLE IF NOT EXISTS tuition_payments (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, tuition_record_id BIGINT UNSIGNED NOT NULL, amount BIGINT NOT NULL, payment_method VARCHAR(32) NOT NULL DEFAULT 'cash', paid_by VARCHAR(320) NOT NULL, paid_by_name VARCHAR(255) NOT NULL DEFAULT '', note VARCHAR(1000) NOT NULL DEFAULT '', paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY tuition_record_id (tuition_record_id), KEY paid_at (paid_at))");
  const paymentMethodColumn = await rows("SHOW COLUMNS FROM tuition_records LIKE 'payment_method'");
  if (!paymentMethodColumn.length) await execute("ALTER TABLE tuition_records ADD COLUMN payment_method VARCHAR(32) NOT NULL DEFAULT 'cash'");
  const collectionTypeColumn=await rows("SHOW COLUMNS FROM tuition_records LIKE 'collection_type'");
  if(!collectionTypeColumn.length)await execute("ALTER TABLE tuition_records ADD COLUMN collection_type VARCHAR(16) NOT NULL DEFAULT 'course'");
  const collectionValueColumn=await rows("SHOW COLUMNS FROM tuition_records LIKE 'collection_value'");
  if(!collectionValueColumn.length)await execute("ALTER TABLE tuition_records ADD COLUMN collection_value BIGINT NOT NULL DEFAULT 0");
  if (method === "GET") {
    const records=await rows("SELECT tr.id,tr.student_id AS studentId,s.code AS studentCode,s.full_name AS studentName,s.phone AS studentPhone,tr.course_id AS courseId,c.name AS courseName,tr.class_id AS classId,cl.name AS className,tr.paid_by_name AS paidByName,tr.payment_method AS paymentMethod,tr.base_amount AS baseAmount,tr.collection_type AS collectionType,tr.collection_value AS collectionValue,tr.discount_type AS discountType,tr.discount_value AS discountValue,tr.discount_amount AS discountAmount,tr.final_amount AS finalAmount,tr.status,tr.note,tr.paid_at AS paidAt,tr.created_at AS createdAt FROM tuition_records tr JOIN students s ON s.id=tr.student_id JOIN courses c ON c.id=tr.course_id LEFT JOIN center_classes cl ON cl.id=tr.class_id ORDER BY tr.id DESC");
    const payments=await rows("SELECT id,tuition_record_id AS tuitionRecordId,amount,payment_method AS paymentMethod,paid_by AS paidBy,paid_by_name AS paidByName,note,paid_at AS paidAt FROM tuition_payments ORDER BY id DESC");
    const paymentMap=new Map<number,typeof payments>();
    for(const payment of payments){const key=Number(payment.tuitionRecordId);paymentMap.set(key,[...(paymentMap.get(key)??[]),payment]);}
    return json({records:records.map(record=>{const history=paymentMap.get(Number(record.id))??[];const recorded=history.reduce((sum,payment)=>sum+Number(payment.amount),0);const paidAmount=history.length?recorded:record.status==="paid"?Number(record.finalAmount):0;return {...record,paidAmount,payments:history.reverse()};})});
  }
  if (method === "POST") {
    const studentId = num(body.studentId), courseId = num(body.courseId), classId = num(body.classId)||null, admissionId = body.admissionId === undefined ? null : num(body.admissionId);
    const paymentMethod = ["cash", "bank_transfer", "card", "other"].includes(String(body.paymentMethod)) ? String(body.paymentMethod) : "cash";
    const collectionType=["month","percent","custom"].includes(String(body.collectionType))?String(body.collectionType):"course";
    const collectionValue=num(body.collectionValue??0);
    const discountType = body.discountType === "percent" ? "percent" : "fixed", discountValue = num(body.discountValue ?? 0);
    if (!Number.isSafeInteger(studentId) || studentId < 1 || !Number.isSafeInteger(courseId) || courseId < 1 || !Number.isSafeInteger(discountValue) || discountValue < 0 || (discountType === "percent" && discountValue > 100)) return fail("Vui lòng chọn học viên, khóa học và nhập mức giảm hợp lệ.");
    const student = await row("SELECT id FROM students WHERE id=? AND status='active' LIMIT 1", [studentId]);
    const course = await row<{id:number;tuition:number;durationMonths:number}>("SELECT id,tuition,duration_months AS durationMonths FROM courses WHERE id=? AND status='active' LIMIT 1", [courseId]);
    if(classId && !await row("SELECT cl.id FROM center_classes cl JOIN courses co ON LOWER(TRIM(co.name))=LOWER(TRIM(cl.course_name)) WHERE cl.id=? AND co.id=? AND cl.status='active'",[classId,courseId]))return fail("Lớp được chọn không thuộc khóa học này.",409);
    if (!student) return fail("Học viên không tồn tại hoặc đã tạm ngưng.");
    if (!course) return fail("Khóa học không tồn tại hoặc đã tạm ngưng.");
    if (admissionId !== null) {
      if (!Number.isSafeInteger(admissionId) || admissionId < 1) return fail("Mã hồ sơ tiếp nhận không hợp lệ.");
      const admission = await row("SELECT student_id AS studentId,course_id AS courseId,status,tuition_record_id AS tuitionRecordId FROM student_admissions WHERE id=? LIMIT 1", [admissionId]);
      if (!admission || admission.status !== "waiting_payment" || admission.tuitionRecordId || Number(admission.studentId) !== studentId || Number(admission.courseId) !== courseId) return fail("Hồ sơ chưa đến bước thu học phí hoặc đã có phiếu học phí.", 409);
    }
    const openInvoice=await row<{id:number;finalAmount:number}>("SELECT id,final_amount AS finalAmount FROM tuition_records WHERE student_id=? AND course_id=? AND status='unpaid' ORDER BY id DESC LIMIT 1",[studentId,courseId]);
    if(openInvoice){
      if(admissionId===null)return fail(`Đã có hóa đơn học phí đang mở PT-${String(openInvoice.id).padStart(6,"0")}. Hãy tiếp tục thu trên hóa đơn đó.`,409);
      await execute("UPDATE student_admissions SET tuition_record_id=?,class_id=? WHERE id=? AND status='waiting_payment' AND tuition_record_id IS NULL",[openInvoice.id,classId,admissionId]);
      return json({id:Number(openInvoice.id),finalAmount:Number(openInvoice.finalAmount),reused:true},200);
    }
    const courseAmount=num(course.tuition);
    if(collectionType==="percent"&&(!Number.isSafeInteger(collectionValue)||collectionValue<1||collectionValue>100))return fail("Hãy nhập tỷ lệ thu từ 1 đến 100%.");
    if(collectionType==="custom"&&(!Number.isSafeInteger(collectionValue)||collectionValue<1))return fail("Số tiền thu phải lớn hơn 0.");
    const totalDiscount=discountType==="percent"?Math.round(courseAmount*discountValue/100):Math.min(discountValue,courseAmount);
    const netAmount=Math.max(0,courseAmount-totalDiscount);
    const grossCollection=collectionType==="month"?Math.round(courseAmount/Math.max(1,Number(course.durationMonths)||1)):collectionType==="percent"?Math.round(courseAmount*collectionValue/100):collectionType==="custom"?collectionValue:courseAmount;
    const finalAmount=Math.min(grossCollection,netAmount);
    const baseAmount=courseAmount;
    const discountAmount=totalDiscount;
    const normalized=discountType==="percent"?discountValue:totalDiscount;
    const result = await transaction(async (connection) => {
      const [inserted] = await connection.execute("INSERT INTO tuition_records (student_id,course_id,class_id,payment_method,base_amount,collection_type,collection_value,discount_type,discount_value,discount_amount,final_amount,status,note) VALUES (?,?,?,?,?,?,?,?,?,?,?,'unpaid',?)", [studentId,courseId,classId,paymentMethod,baseAmount,collectionType,collectionValue,discountType,normalized,discountAmount,finalAmount,text(body.note)]);
      const insertId = (inserted as { insertId: number }).insertId;
      const courseBalance=Math.max(0,netAmount-finalAmount);
      let balanceId:number|null=null;
      if(courseBalance>0){
        const [balanceInsert]=await connection.execute("INSERT INTO tuition_records (student_id,course_id,class_id,payment_method,base_amount,collection_type,collection_value,discount_type,discount_value,discount_amount,final_amount,status,note) VALUES (?,?,?,?,?,'custom',?,'fixed',0,0,?,'unpaid',?)",[studentId,courseId,classId,paymentMethod,courseBalance,courseBalance,courseBalance,`Còn lại sau giảm giá, từ phiếu PT-${String(insertId).padStart(6,"0")}`]);
        balanceId=Number((balanceInsert as {insertId:number}).insertId);
      }
      if (admissionId !== null) await connection.execute("UPDATE student_admissions SET tuition_record_id=?,class_id=? WHERE id=?", [balanceId??insertId,classId,admissionId]);
      return insertId;
    });
    return json({ id: result, baseAmount, discountAmount, finalAmount }, 201);
  }
  if (method === "DELETE") {
    if (access.role !== "admin") return fail("Chỉ Admin được xóa phiếu học phí.", 403);
    const id = num(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail("Mã phiếu học phí không hợp lệ.");
    const current = await row<{status:string;finalAmount:number}>("SELECT status,final_amount AS finalAmount FROM tuition_records WHERE id=? LIMIT 1", [id]);
    if (!current) return fail("Không tìm thấy phiếu học phí.", 404);
    if (current.status !== "unpaid") return fail("Chỉ được xóa hóa đơn chưa xác nhận thu tiền.", 409);
    if(Number((await row<{count:number}>("SELECT COUNT(*) AS count FROM tuition_payments WHERE tuition_record_id=?",[id]))?.count)>0)return fail("Không thể xóa hóa đơn đã có lần thu tiền.",409);
    await transaction(async connection => {
      await connection.execute("UPDATE student_admissions SET tuition_record_id=NULL,status='waiting_payment',class_id=NULL WHERE tuition_record_id=? AND status IN ('waiting_payment','waiting_class')", [id]);
      await connection.execute("DELETE FROM tuition_records WHERE id=? AND status='unpaid'", [id]);
    });
    return json({ok:true});
  }
  if (method === "PATCH") {
    const id = num(body.id), status = body.status === "paid" ? "paid" : "unpaid";
    if (!Number.isSafeInteger(id) || id < 1) return fail("Mã khoản học phí không hợp lệ.");
    const current = await row<{status:string;finalAmount:number}>("SELECT status,final_amount AS finalAmount FROM tuition_records WHERE id=? LIMIT 1", [id]);
    if (!current) return fail("Không tìm thấy phiếu học phí.", 404);
    if(body.action==="payment"){
      const amount=num(body.amount),paymentMethod=["cash","bank_transfer","card","other"].includes(String(body.paymentMethod))?String(body.paymentMethod):"cash";
      return transaction(async connection=>{
        const [invoiceRows]=await connection.execute("SELECT status,final_amount AS finalAmount FROM tuition_records WHERE id=? FOR UPDATE",[id]);
        const invoice=(invoiceRows as Array<{status:string;finalAmount:number}>)[0];
        if(!invoice)return fail("Không tìm thấy hóa đơn học phí.",404);
        if(invoice.status==="paid")return fail("Hóa đơn này đã thu đủ.",409);
        const [totalRows]=await connection.execute("SELECT COALESCE(SUM(amount),0) AS paid FROM tuition_payments WHERE tuition_record_id=?",[id]);
        const paidSoFar=Number((totalRows as Array<{paid:number}>)[0]?.paid)||0,remaining=Math.max(0,Number(invoice.finalAmount)-paidSoFar);
        if(!Number.isSafeInteger(amount)||amount<1||amount>remaining)return fail(`Số tiền thu phải từ 1 đến ${remaining} đồng.`);
        const paidTotal=paidSoFar+amount,fullyPaid=paidTotal>=Number(invoice.finalAmount);
        if(paidSoFar===0&&amount<Number(invoice.finalAmount)){
          const [sourceRows]=await connection.execute("SELECT student_id AS studentId,course_id AS courseId,class_id AS classId,payment_method AS paymentMethod,base_amount AS baseAmount,discount_type AS discountType,discount_value AS discountValue,discount_amount AS discountAmount,note FROM tuition_records WHERE id=? FOR UPDATE",[id]);
          const source=(sourceRows as Array<{studentId:number;courseId:number;classId:number|null;paymentMethod:string;baseAmount:number;discountType:string;discountValue:number;discountAmount:number;note:string}>)[0];
          const balance=Number(invoice.finalAmount)-amount;
          const [balanceInsert]=await connection.execute("INSERT INTO tuition_records (student_id,course_id,class_id,payment_method,base_amount,collection_type,collection_value,discount_type,discount_value,discount_amount,final_amount,status,note) VALUES (?,?,?,?,?,'custom',?,'fixed',0,0,?,'unpaid',?)",[source.studentId,source.courseId,source.classId,source.paymentMethod,source.baseAmount,balance,balance,`Còn lại từ phiếu PT-${String(id).padStart(6,"0")}`]);
          const balanceId=Number((balanceInsert as {insertId:number}).insertId);
          await connection.execute("UPDATE student_admissions SET tuition_record_id=?,status='waiting_payment' WHERE tuition_record_id=?",[balanceId,id]);
        }
        await connection.execute("INSERT INTO tuition_payments (tuition_record_id,amount,payment_method,paid_by,paid_by_name) VALUES (?,?,?,?,?)",[id,amount,paymentMethod,access.user.email,access.user.displayName]);
        await connection.execute("UPDATE tuition_records SET status=?,payment_method=?,paid_at=IF(?=1,CURRENT_TIMESTAMP,paid_at),paid_by=IF(?=1,?,paid_by),paid_by_name=IF(?=1,?,paid_by_name) WHERE id=?",[fullyPaid?"paid":"unpaid",paymentMethod,fullyPaid?1:0,fullyPaid?1:0,access.user.email,fullyPaid?1:0,access.user.displayName,id]);
        if(fullyPaid)await connection.execute("UPDATE student_admissions SET status='waiting_class' WHERE tuition_record_id=? AND status='waiting_payment'",[id]);
        return json({ok:true,paidAmount:paidTotal,remaining:Math.max(0,Number(invoice.finalAmount)-paidTotal),fullyPaid});
      });
    }
    if (body.action === "edit") {
      if (current.status !== "unpaid") return fail("Chỉ có thể sửa phiếu chưa xác nhận thu.", 409);
      const classId = num(body.classId) || null;
      const paymentMethod = ["cash", "bank_transfer", "card", "other"].includes(String(body.paymentMethod)) ? String(body.paymentMethod) : "cash";
      const discountType = body.discountType === "percent" ? "percent" : "fixed";
      const discountValue = num(body.discountValue ?? 0);
      const record = await row<{courseId:number;tuition:number;durationMonths:number;collectionType:string;collectionValue:number}>("SELECT tr.course_id AS courseId,c.tuition,c.duration_months AS durationMonths,tr.collection_type AS collectionType,tr.collection_value AS collectionValue FROM tuition_records tr JOIN courses c ON c.id=tr.course_id WHERE tr.id=? LIMIT 1", [id]);
      if (!record || !Number.isSafeInteger(discountValue) || discountValue < 0 || (discountType === "percent" && discountValue > 100)) return fail("Mức giảm giá không hợp lệ.");
      if (classId && !await row("SELECT cl.id FROM center_classes cl JOIN courses co ON LOWER(TRIM(co.name))=LOWER(TRIM(cl.course_name)) WHERE cl.id=? AND co.id=? AND cl.status='active'", [classId,record.courseId])) return fail("Lớp được chọn không thuộc khóa học này.", 409);
      const collectionType=["course","month","percent","custom"].includes(String(body.collectionType))?String(body.collectionType):record.collectionType;
      const collectionValue=num(body.collectionValue ?? body.discountValue);
      if(collectionType !== "course"){
        const amount=collectionType === "month" ? Math.round(num(record.tuition)/Math.max(1,num(record.durationMonths))) : collectionType === "percent" ? Math.round(num(record.tuition)*collectionValue/100) : collectionValue;
        if(!Number.isSafeInteger(amount)||amount<1)return fail("Số tiền thu không hợp lệ.");
        await execute("UPDATE tuition_records SET class_id=?,payment_method=?,base_amount=?,collection_type=?,collection_value=?,discount_type='fixed',discount_value=0,discount_amount=0,final_amount=?,note=? WHERE id=? AND status='unpaid'",[classId,paymentMethod,amount,collectionType,collectionValue,amount,text(body.note),id]);
        await execute("UPDATE student_admissions SET class_id=? WHERE tuition_record_id=? AND status IN ('waiting_payment','waiting_class')", [classId,id]);
        return json({ok:true});
      }
      const baseAmount = num(record.tuition);
      const normalized = discountType === "fixed" ? Math.min(discountValue,baseAmount) : discountValue;
      const discountAmount = discountType === "percent" ? Math.round(baseAmount * normalized / 100) : normalized;
      await transaction(async connection => {
        await connection.execute("UPDATE tuition_records SET class_id=?,payment_method=?,discount_type=?,discount_value=?,discount_amount=?,final_amount=?,note=? WHERE id=? AND status='unpaid'", [classId,paymentMethod,discountType,normalized,discountAmount,Math.max(0,baseAmount-discountAmount),text(body.note),id]);
        await connection.execute("UPDATE student_admissions SET class_id=? WHERE tuition_record_id=? AND status IN ('waiting_payment','waiting_class')", [classId,id]);
      });
      return json({ok:true});
    }
    if (current.status === "paid" && status === "unpaid" && access.role === "cashier") return fail("Thu ngân không có quyền hoàn tác phiếu đã xác nhận thu tiền.", 403);
    if (status === "unpaid") {
      const admission = await row("SELECT student_id AS studentId,class_id AS classId,status FROM student_admissions WHERE tuition_record_id=? LIMIT 1", [id]);
      if (admission?.status === "assigned" && access.role !== "admin") return fail("Chỉ Admin mới được hoàn tác khoản thu sau khi đã xếp lớp.", 409);
      if (admission?.status === "assigned") {
        await transaction(async (connection) => {
          await restoreTuitionRollback(connection, id);
          await connection.execute("UPDATE student_admissions SET status='waiting_payment',class_id=NULL,assigned_at=NULL WHERE tuition_record_id=?", [id]);
          await connection.execute("UPDATE student_enrollments SET status='completed' WHERE student_id=? AND class_id=? AND status='active'", [admission.studentId,admission.classId]);
        });
        return json({ ok: true });
      }
    }
    await transaction(async (connection) => {
      const allowedPaymentMethods = ["cash", "bank_transfer", "card", "other"];
      const paymentMethod = allowedPaymentMethods.includes(String(body.paymentMethod)) ? String(body.paymentMethod) : "cash";
      if (status === "unpaid") await restoreTuitionRollback(connection, id);
      else await connection.execute("UPDATE tuition_records SET status=?,payment_method=?,paid_at=CURRENT_TIMESTAMP,paid_by=?,paid_by_name=? WHERE id=?", [status,paymentMethod,access.user.email,access.user.displayName,id]);
      await connection.execute("UPDATE student_admissions SET status=?,class_id=IF(?='unpaid',NULL,class_id) WHERE tuition_record_id=? AND status IN ('waiting_payment','waiting_class')", [status === "paid" ? "waiting_class" : "waiting_payment",status,id]);
    });
    return json({ ok: true });
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

function canViewAdmissions(access: CenterAccess) {
  return hasPermission(access, "reception.view") || hasPermission(access, "waiting_test.view") || hasPermission(access, "class_placement.view");
}
function canAssignClass(access: CenterAccess) {
  return hasPermission(access, "reception.manage") || hasPermission(access, "class_placement.manage");
}

async function admissionsApi(access: CenterAccess, method: string, body: Body) {
  if (method === "GET") {
    if (!canViewAdmissions(access)) return fail("Bạn không có quyền xem hồ sơ tiếp nhận hoặc danh sách chờ xếp lớp.", 403);
  } else if (body.action === "assign_class") {
    if (!canAssignClass(access)) return fail("Bạn không có quyền xếp lớp.", 403);
  } else if (!hasPermission(access, "reception.manage")) {
    return fail("Bạn không có quyền quản lý tiếp nhận.", 403);
  }
  if (method === "GET") return json({ admissions: await rows("SELECT a.id,a.student_id AS studentId,s.code AS studentCode,s.full_name AS studentName,s.phone,s.guardian_name AS guardianName,s.guardian_phone AS guardianPhone,a.course_id AS courseId,co.name AS courseName,co.tuition,a.referrer_employee_id AS referrerEmployeeId,ref.full_name AS referrerName,a.commission_percent AS commissionPercent,a.status,a.tuition_record_id AS tuitionRecordId,tr.status AS tuitionStatus,tr.final_amount AS finalAmount,a.class_id AS classId,cl.name AS className,a.created_at AS createdAt,a.tested_at AS testedAt,a.assigned_at AS assignedAt FROM student_admissions a JOIN students s ON s.id=a.student_id JOIN courses co ON co.id=a.course_id LEFT JOIN employees ref ON ref.id=a.referrer_employee_id LEFT JOIN tuition_records tr ON tr.id=a.tuition_record_id LEFT JOIN center_classes cl ON cl.id=a.class_id ORDER BY a.id DESC") });
  if (method === "POST") {
    const courseId = num(body.courseId);
    const existingStudentId = num(body.studentId);
    const fullName = text(body.fullName);
    if (!Number.isSafeInteger(courseId) || courseId < 1) return fail("Vui lòng chọn khóa học đăng ký.");
    if (!await row("SELECT id FROM courses WHERE id=? AND status='active' LIMIT 1", [courseId])) return fail("Khóa học không tồn tại hoặc đã tạm ngưng.");
    const referrerEmployeeId = num(body.referrerEmployeeId) || null;
    const commissionPercent = num(body.commissionPercent || 0);
    if (commissionPercent < 0 || commissionPercent > 100) return fail("Tỷ lệ hoa hồng phải từ 0 đến 100%.");
    if (Number.isSafeInteger(existingStudentId) && existingStudentId > 0) {
      const existing = await row<{ id: number; code: string; status: string }>(
        "SELECT id, code, status FROM students WHERE id=? LIMIT 1",
        [existingStudentId],
      );
      if (!existing || existing.status !== "active") return fail("Học viên không tồn tại hoặc đã tạm ngưng.", 404);
      const admission = await transaction(async connection => {
        await connection.execute(
          "UPDATE students SET phone=?,guardian_name=?,guardian_phone=?,note=IF(?='',note,?) WHERE id=?",
          [text(body.phone), text(body.guardianName), text(body.guardianPhone), text(body.note), text(body.note), existingStudentId],
        );
        const [admissionResult] = await connection.execute(
          "INSERT INTO student_admissions (student_id,course_id,referrer_employee_id,commission_percent,status) VALUES (?,?,?,?,'waiting_test')",
          [existingStudentId, courseId, referrerEmployeeId, commissionPercent],
        );
        return { studentId: existingStudentId, id: (admissionResult as { insertId: number }).insertId, code: existing.code };
      });
      return json(admission, 201);
    }
    if (!fullName) return fail("Vui lòng chọn học viên có sẵn hoặc nhập tên học viên mới.");
    const code = await nextStudentCode();
    const admission = await transaction(async connection => {
      const [studentResult] = await connection.execute(
        "INSERT INTO students (code,full_name,phone,guardian_name,guardian_phone,status,note) VALUES (?,?,?,?,?,'active',?)",
        [code, fullName, text(body.phone), text(body.guardianName), text(body.guardianPhone), text(body.note)],
      );
      const studentId = (studentResult as { insertId: number }).insertId;
      const [admissionResult] = await connection.execute(
        "INSERT INTO student_admissions (student_id,course_id,referrer_employee_id,commission_percent,status) VALUES (?,?,?,?,'waiting_test')",
        [studentId, courseId, referrerEmployeeId, commissionPercent],
      );
      return { studentId, id: (admissionResult as { insertId: number }).insertId };
    });
    return json({ ...admission, code }, 201);
  }
  if (method === "PATCH") {
    const id = num(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail("Mã hồ sơ tiếp nhận không hợp lệ.");
    if (body.action === "tested") {
      const admission = await row("SELECT id,status FROM student_admissions WHERE id=? LIMIT 1", [id]);
      if (!admission) return fail("Không tìm thấy hồ sơ tiếp nhận.", 404);
      if (admission.status !== "waiting_test") return fail("Hồ sơ này không còn chờ test đầu vào.", 409);
      await execute("UPDATE student_admissions SET status='waiting_payment',tested_at=CURRENT_TIMESTAMP WHERE id=?", [id]);
      return json({ ok: true });
    }
    if (body.action === "assign_class") {
      const classId = num(body.classId);
      if (!Number.isSafeInteger(classId) || classId < 1) return fail("Vui lòng chọn lớp học.");
      const admission = await row("SELECT a.student_id AS studentId,a.status,tr.status AS tuitionStatus,co.name AS courseName FROM student_admissions a JOIN courses co ON co.id=a.course_id LEFT JOIN tuition_records tr ON tr.id=a.tuition_record_id WHERE a.id=? LIMIT 1", [id]);
      if (!admission) return fail("Không tìm thấy hồ sơ tiếp nhận.", 404);
      if (admission.status !== "waiting_class" || admission.tuitionStatus !== "paid") return fail("Chỉ xếp lớp sau khi đã thu học phí.", 409);
      const classroom = await row<{ id: number; teacherId: number | null; capacity: number; studentCount: number }>(
        "SELECT id,teacher_id AS teacherId,capacity,(SELECT COUNT(*) FROM student_enrollments se WHERE se.class_id=center_classes.id AND se.status='active') AS studentCount FROM center_classes WHERE id=? AND status='active' AND LOWER(TRIM(course_name))=LOWER(TRIM(?)) LIMIT 1",
        [classId, admission.courseName],
      );
      if (!classroom) return fail("Lớp không khớp khóa học hoặc đang tạm ngưng.");
      if (access.role === "teacher" && Number(classroom.teacherId) !== access.employeeId) return fail("Giáo viên chỉ xếp học viên vào lớp mình phụ trách.", 403);
      if (num(classroom.studentCount) >= num(classroom.capacity)) return fail("Lớp đã đủ sĩ số.", 409);
      const startSessionNumber = await normalizeStartSessionNumber(classId, body.startSessionNumber);
      await transaction(async (connection) => {
        await connection.execute("INSERT INTO student_enrollments (student_id,class_id,status,start_session_number) VALUES (?,?, 'active',?) ON DUPLICATE KEY UPDATE status='active',start_session_number=VALUES(start_session_number)", [admission.studentId,classId,startSessionNumber]);
        await connection.execute("UPDATE student_admissions SET status='assigned',class_id=?,assigned_at=CURRENT_TIMESTAMP WHERE id=?", [classId,id]);
      });
      return json({ ok: true });
    }
    return fail("Thao tác tiếp nhận không hợp lệ.");
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

async function classProgramApi(access: CenterAccess, method: string, body: Body, url: URL) {
  if (method === "GET") {
    const classId = num(url.searchParams.get("classId"));
    if (!Number.isSafeInteger(classId) || classId < 1) return fail("Hãy chọn lớp học.");
    const classroom = await row<{id:number;teacherId:number|null}>("SELECT id,teacher_id AS teacherId FROM center_classes WHERE id=?", [classId]);
    if (!classroom) return fail("Không tìm thấy lớp học.",404);
    if (access.role === "teacher" && Number(classroom.teacherId) !== access.employeeId) return fail("Bạn không được xem lớp học này.",403);
    const [sessions, students] = await Promise.all([
      rows("SELECT s.id,s.session_number AS sessionNumber,s.title,s.content,s.class_review AS classReview,DATE_FORMAT(s.lesson_date,'%Y-%m-%d') AS lessonDate FROM class_program_sessions s WHERE s.class_id=? ORDER BY s.session_number", [classId]),
      rows("SELECT st.id,st.code,st.full_name AS fullName,COALESCE(e.start_session_number,1) AS startSessionNumber FROM students st JOIN student_enrollments e ON e.student_id=st.id AND e.status='active' WHERE e.class_id=? ORDER BY st.full_name", [classId]),
    ]);
    const reviews = sessions.length ? await rows(`SELECT r.id,r.session_id AS sessionId,r.student_id AS studentId,r.attendance_status AS attendanceStatus,r.score,r.comment,r.reviewed_by AS reviewedBy FROM student_session_reviews r WHERE r.session_id IN (${sessions.map(()=>"?").join(",")})`, sessions.map(s=>Number(s.id))) : [];
    return json({sessions,students,reviews});
  }
  const classId = num(body.classId), sessionNumber = num(body.sessionNumber);
  if (!Number.isSafeInteger(classId) || classId < 1) return fail("Lớp học không hợp lệ.");
  const classroom = await row<{id:number;teacherId:number|null}>("SELECT id,teacher_id AS teacherId FROM center_classes WHERE id=?", [classId]);
  if (!classroom) return fail("Không tìm thấy lớp học.",404);
  if (access.role === "teacher" && Number(classroom.teacherId) !== access.employeeId) return fail("Bạn không được cập nhật lớp học này.",403);
  if(method==="PATCH"&&body.action==="class_review"){
    if(!hasPermission(access,"program.manage"))return fail("Bạn không có quyền ghi đánh giá chung của lớp.",403);
    const sessionId=num(body.sessionId);
    if(!Number.isSafeInteger(sessionId)||sessionId<1)return fail("Thiếu buổi học cần đánh giá.");
    if(!await row("SELECT id FROM class_program_sessions WHERE id=? AND class_id=?",[sessionId,classId]))return fail("Không tìm thấy buổi học trong lớp này.",404);
    await execute("UPDATE class_program_sessions SET class_review=? WHERE id=? AND class_id=?",[text(body.classReview),sessionId,classId]);
    return json({ok:true});
  }
  if (method === "POST") {
    if (!hasPermission(access,"program.manage")) return fail("Bạn không có quyền sửa khung chương trình.",403);
    const title=text(body.title), content=text(body.content);
    const lessonDateInput=text(body.lessonDate);
    const lessonDate=lessonDateInput?lessonDateInput:null;
    if (!Number.isSafeInteger(sessionNumber)||sessionNumber<1||!title) return fail("Hãy nhập buổi học và tên nội dung.");
    if (lessonDate && !validDate(lessonDate)) return fail("Ngày học không hợp lệ.");
    const classSchedule=await row<{schedule:string}>("SELECT schedule FROM center_classes WHERE id=?",[classId]);
    const weekdays=parseWeekdaysFromSchedule(classSchedule?.schedule??"");
    const existingSessions=await rows<{sessionNumber:number}>("SELECT session_number AS sessionNumber FROM class_program_sessions WHERE class_id=? ORDER BY session_number",[classId]);
    const sessionNumbers=[...new Set([...existingSessions.map(item => Number(item.sessionNumber)), sessionNumber])].sort((a, b) => a - b);
    const shouldReschedule=Boolean(lessonDate&&weekdays.length>=1&&sessionNumbers.length>=1);
    if (shouldReschedule && !isClassLessonWeekday(lessonDate!, weekdays)) {
      return fail(`Ngày học phải rơi vào ${weekdays.map(day => weekdayLabels[day]).join(", ")} theo lịch lớp.`);
    }
  const saveSession=async(connection: Awaited<ReturnType<import("mysql2/promise").Pool["getConnection"]>>)=>{
      if(shouldReschedule){
        const dates=rebuildSessionDates(sessionNumber,lessonDate!,sessionNumbers,weekdays);
        for(const number of sessionNumbers){
          const date=dates[number]??null;
          const rowTitle=number===sessionNumber?title:`Buổi ${number}`;
          const rowContent=number===sessionNumber?content:"";
          const found=existingSessions.find(item=>Number(item.sessionNumber)===number);
          if(found){
            if(number===sessionNumber) await connection.execute("UPDATE class_program_sessions SET title=?,content=?,lesson_date=? WHERE class_id=? AND session_number=?",[title,content,date,classId,number]);
            else await connection.execute("UPDATE class_program_sessions SET lesson_date=? WHERE class_id=? AND session_number=?",[date,classId,number]);
          }else await connection.execute("INSERT INTO class_program_sessions (class_id,session_number,title,content,lesson_date) VALUES (?,?,?,?,?)",[classId,number,rowTitle,rowContent,date]);
        }
        return;
      }
      await connection.execute("INSERT INTO class_program_sessions (class_id,session_number,title,content,lesson_date) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),content=VALUES(content),lesson_date=VALUES(lesson_date)",[classId,sessionNumber,title,content,lessonDate]);
    };
    await transaction(saveSession);
    return json({ok:true,rescheduled:shouldReschedule},201);
  }
  if (method === "PATCH") {
    if (!hasPermission(access,"program.manage")) return fail("Bạn không có quyền ghi đánh giá buổi học.",403);
    const sessionId=num(body.sessionId), studentId=num(body.studentId);
    if (!Number.isSafeInteger(sessionId)||sessionId<1||!Number.isSafeInteger(studentId)||studentId<1) return fail("Thiếu thông tin buổi học hoặc học viên.");
    const session=await row<{id:number;sessionNumber:number}>("SELECT id,session_number AS sessionNumber FROM class_program_sessions WHERE id=? AND class_id=?",[sessionId,classId]);
    const enrolled=await row<{id:number;startSessionNumber:number}>("SELECT id,COALESCE(start_session_number,1) AS startSessionNumber FROM student_enrollments WHERE student_id=? AND class_id=? AND status='active'",[studentId,classId]);
    if (!session||!enrolled) return fail("Học viên chưa được xếp vào lớp này.",409);
    if (Number(session.sessionNumber) < Number(enrolled.startSessionNumber)) return fail("Học viên chỉ tham gia từ buổi "+enrolled.startSessionNumber+" trở đi.",409);
    const attendanceStatus=["present","absent","makeup"].includes(String(body.attendanceStatus))?String(body.attendanceStatus):"present";
    const score=body.score===""||body.score===null||body.score===undefined?null:num(body.score);
    if(score!==null&&(!Number.isFinite(score)||score<0||score>10))return fail("Điểm đánh giá phải từ 0 đến 10.");
    await execute("INSERT INTO student_session_reviews (session_id,student_id,attendance_status,score,comment,reviewed_by) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE attendance_status=VALUES(attendance_status),score=VALUES(score),comment=VALUES(comment),reviewed_by=VALUES(reviewed_by),updated_at=CURRENT_TIMESTAMP",[sessionId,studentId,attendanceStatus,score,text(body.comment),access.user.email]);
    return json({ok:true});
  }
  return fail("Phương thức không được hỗ trợ.",405);
}

async function classRollApi(access: CenterAccess, method: string, body: Body, url: URL) {
  const date = method === "GET" ? text(url.searchParams.get("date")) : text(body.date);
  if (!validDate(date)) return fail("Ngày học không hợp lệ.");
  if (method === "GET") {
    const teacherOnly = access.role === "teacher";
    const sessions = await rows<{sessionId:number;sessionNumber:number;title:string;classId:number;code:string;name:string;room:string;startTime:string;endTime:string;capacity:number}>(
      `SELECT s.id AS sessionId,s.session_number AS sessionNumber,s.title,c.id AS classId,c.code,c.name,c.room,c.start_time AS startTime,c.end_time AS endTime,c.capacity FROM class_program_sessions s JOIN center_classes c ON c.id=s.class_id WHERE DATE_FORMAT(s.lesson_date,'%Y-%m-%d')=? AND c.status='active'${teacherOnly ? " AND c.teacher_id=?" : ""} ORDER BY c.start_time,c.name,s.session_number`,
      teacherOnly ? [date, access.employeeId] : [date],
    );
    if (!sessions.length) return json({ date, classes: [] });
    const classIds = [...new Set(sessions.map(s => Number(s.classId)))];
    const sessionIds = sessions.map(s => Number(s.sessionId));
    const [students, reviews] = await Promise.all([
      rows<{classId:number;id:number;code:string;fullName:string;startSessionNumber:number}>(`SELECT e.class_id AS classId,st.id,st.code,st.full_name AS fullName,COALESCE(e.start_session_number,1) AS startSessionNumber FROM student_enrollments e JOIN students st ON st.id=e.student_id WHERE e.status='active' AND e.class_id IN (${classIds.map(() => "?").join(",")}) ORDER BY st.full_name`, classIds),
      rows<{sessionId:number;studentId:number;attendanceStatus:string;comment:string}>(`SELECT session_id AS sessionId,student_id AS studentId,attendance_status AS attendanceStatus,comment FROM student_session_reviews WHERE session_id IN (${sessionIds.map(() => "?").join(",")})`, sessionIds),
    ]);
    const classes = sessions.map(session => ({
      ...session,
      startTime: String(session.startTime ?? "").slice(0, 5),
      endTime: String(session.endTime ?? "").slice(0, 5),
      students: students.filter(student => Number(student.classId) === Number(session.classId) && Number(session.sessionNumber) >= Number(student.startSessionNumber)).map(student => {
        const review = reviews.find(item => Number(item.sessionId) === Number(session.sessionId) && Number(item.studentId) === Number(student.id));
        return {
          id: Number(student.id),
          code: student.code,
          fullName: student.fullName,
          status: review?.attendanceStatus ?? "",
          comment: review?.comment ?? "",
          saved: Boolean(review),
        };
      }),
    }));
    return json({ date, classes });
  }
  if (method !== "POST") return fail("Phương thức không được hỗ trợ.", 405);
  const entries = Array.isArray(body.entries) ? body.entries as Body[] : [];
  if (!entries.length) return fail("Chưa có sĩ số để lưu.");
  const parsed: {sessionId:number;studentId:number;status:string;comment:string}[] = [];
  for (const entry of entries) {
    const sessionId = num(entry.sessionId), studentId = num(entry.studentId), status = text(entry.status);
    if (!Number.isSafeInteger(sessionId) || sessionId < 1 || !Number.isSafeInteger(studentId) || studentId < 1 || !["present", "absent"].includes(status)) return fail("Sĩ số cần buổi học, học viên và trạng thái có mặt hoặc vắng.");
    const comment = status === "absent" ? text(entry.comment).slice(0, 2000) : "";
    parsed.push({ sessionId, studentId, status, comment });
  }
  for (const item of parsed) {
    const session = await row<{classId:number;teacherId:number|null;sessionNumber:number}>("SELECT s.class_id AS classId,s.session_number AS sessionNumber,c.teacher_id AS teacherId FROM class_program_sessions s JOIN center_classes c ON c.id=s.class_id WHERE s.id=? AND DATE_FORMAT(s.lesson_date,'%Y-%m-%d')=? AND c.status='active'", [item.sessionId, date]);
    if (!session) return fail("Buổi học không thuộc ngày đã chọn.", 404);
    if (access.role === "teacher" && Number(session.teacherId) !== access.employeeId) return fail("Bạn không được điểm danh lớp này.", 403);
    const enrolled = await row<{id:number;startSessionNumber:number}>("SELECT id,COALESCE(start_session_number,1) AS startSessionNumber FROM student_enrollments WHERE student_id=? AND class_id=? AND status='active'", [item.studentId, session.classId]);
    if (!enrolled) return fail("Học viên chưa được xếp vào lớp này.", 409);
    if (Number(session.sessionNumber) < Number(enrolled.startSessionNumber)) return fail("Học viên chỉ tham gia từ buổi "+enrolled.startSessionNumber+" trở đi.", 409);
  }
  await transaction(async connection => {
    for (const item of parsed) await connection.execute("INSERT INTO student_session_reviews (session_id,student_id,attendance_status,comment,reviewed_by) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE attendance_status=VALUES(attendance_status),comment=IF(VALUES(attendance_status)='absent',VALUES(comment),comment),reviewed_by=VALUES(reviewed_by),updated_at=CURRENT_TIMESTAMP", [item.sessionId, item.studentId, item.status, item.comment, access.user.email]);
  });
  return json({ ok: true, saved: parsed.length });
}

async function booksApi(access: CenterAccess, method: string, body: Body, url: URL) {
  const buyerNameColumn=await row("SHOW COLUMNS FROM book_sales LIKE 'buyer_name'");
  if(!buyerNameColumn)await execute("ALTER TABLE book_sales ADD COLUMN buyer_name VARCHAR(255) NULL");
  const paymentMethodColumn=await row("SHOW COLUMNS FROM book_sales LIKE 'payment_method'");
  if(!paymentMethodColumn)await execute("ALTER TABLE book_sales ADD COLUMN payment_method VARCHAR(32) NOT NULL DEFAULT 'cash'");
  const saleCodeColumn=await row("SHOW COLUMNS FROM book_sales LIKE 'sale_code'");
  if(!saleCodeColumn)await execute("ALTER TABLE book_sales ADD COLUMN sale_code VARCHAR(64) NOT NULL DEFAULT ''");
  if (method === "GET") {
    if (!hasPermission(access,"books.view")) return fail("Bạn không có quyền xem kho sách.",403);
    await execute("CREATE TABLE IF NOT EXISTS book_receipts (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, book_id BIGINT UNSIGNED NOT NULL, quantity INT NOT NULL, unit_cost BIGINT NOT NULL DEFAULT 0, received_on DATE NOT NULL, note VARCHAR(500) NOT NULL DEFAULT '', received_by VARCHAR(320) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY book_date (book_id, received_on))");
    const costColumn=await row("SHOW COLUMNS FROM book_receipts LIKE 'unit_cost'");
    if(!costColumn) await execute("ALTER TABLE book_receipts ADD COLUMN unit_cost BIGINT NOT NULL DEFAULT 0");
    const bookSupplierColumn=await row("SHOW COLUMNS FROM book_receipts LIKE 'supplier'");
    if(!bookSupplierColumn) await execute("ALTER TABLE book_receipts ADD COLUMN supplier VARCHAR(255) NOT NULL DEFAULT ''");
    const bookReceiptCodeColumn=await row("SHOW COLUMNS FROM book_receipts LIKE 'receipt_code'");
    if(!bookReceiptCodeColumn) await execute("ALTER TABLE book_receipts ADD COLUMN receipt_code VARCHAR(64) NOT NULL DEFAULT ''");
    const publisherColumn=await row("SHOW COLUMNS FROM center_books LIKE 'publisher'");
    if(!publisherColumn) await execute("ALTER TABLE center_books ADD COLUMN publisher VARCHAR(255) NOT NULL DEFAULT ''");
    const month=url.searchParams.get("month")||"";
    let monthly: unknown[] = [];
    if (/^\d{4}-\d{2}$/.test(month)) {
      const start=`${month}-01`;
      const [year,mon]=month.split("-").map(Number);
      const end=new Date(Date.UTC(year,mon,1)).toISOString().slice(0,10);
      monthly=await rows("SELECT b.id,b.title,b.code,(COALESCE(rb.qty,0)-COALESCE(sb.qty,0)) AS opening,COALESCE(ri.qty,0) AS inbound,COALESCE(so.qty,0) AS outbound FROM center_books b LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM book_receipts WHERE received_on < ? GROUP BY book_id) rb ON rb.book_id=b.id LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM book_sales WHERE sold_at < ? GROUP BY book_id) sb ON sb.book_id=b.id LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM book_receipts WHERE received_on >= ? AND received_on < ? GROUP BY book_id) ri ON ri.book_id=b.id LEFT JOIN (SELECT book_id,SUM(quantity) qty FROM book_sales WHERE sold_at >= ? AND sold_at < ? GROUP BY book_id) so ON so.book_id=b.id HAVING opening<>0 OR inbound<>0 OR outbound<>0 ORDER BY b.title",[start,start,start,end,start,end]);
    }
    return json({books:await rows("SELECT id,title,code,publisher,stock,cost_price AS costPrice,sale_price AS salePrice,status FROM center_books ORDER BY title"),sales:await rows("SELECT s.id,s.sale_code AS saleCode,s.book_id AS bookId,b.title,s.student_id AS studentId,COALESCE(NULLIF(s.buyer_name,''),st.full_name) AS buyerName,s.quantity,s.unit_price AS unitPrice,s.payment_method AS paymentMethod,s.sold_by AS soldBy,s.sold_at AS soldAt FROM book_sales s JOIN center_books b ON b.id=s.book_id LEFT JOIN students st ON st.id=s.student_id ORDER BY s.id DESC LIMIT 250"),receipts:await rows("SELECT r.id,r.receipt_code AS receiptCode,r.book_id AS bookId,b.title,r.quantity,r.unit_cost AS unitCost,r.received_on AS receivedOn,r.supplier,r.received_by AS receivedBy FROM book_receipts r JOIN center_books b ON b.id=r.book_id ORDER BY r.received_on DESC, r.id DESC LIMIT 100"),monthly});
  }
  await execute("CREATE TABLE IF NOT EXISTS book_receipts (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, book_id BIGINT UNSIGNED NOT NULL, quantity INT NOT NULL, unit_cost BIGINT NOT NULL DEFAULT 0, received_on DATE NOT NULL, note VARCHAR(500) NOT NULL DEFAULT '', received_by VARCHAR(320) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY book_date (book_id, received_on))");
  const hasCost=await row("SHOW COLUMNS FROM book_receipts LIKE 'unit_cost'");
  if(!hasCost) await execute("ALTER TABLE book_receipts ADD COLUMN unit_cost BIGINT NOT NULL DEFAULT 0");
  const hasBookSupplier=await row("SHOW COLUMNS FROM book_receipts LIKE 'supplier'");
  if(!hasBookSupplier) await execute("ALTER TABLE book_receipts ADD COLUMN supplier VARCHAR(255) NOT NULL DEFAULT ''");
  const hasBookReceiptCode=await row("SHOW COLUMNS FROM book_receipts LIKE 'receipt_code'");
  if(!hasBookReceiptCode) await execute("ALTER TABLE book_receipts ADD COLUMN receipt_code VARCHAR(64) NOT NULL DEFAULT ''");
  const hasPublisher=await row("SHOW COLUMNS FROM center_books LIKE 'publisher'");
  if(!hasPublisher) await execute("ALTER TABLE center_books ADD COLUMN publisher VARCHAR(255) NOT NULL DEFAULT ''");
  if (!hasPermission(access,(method==="POST"&&body.action==="sell")||(method==="PATCH"&&body.action==="update_sale")?"books.sell":"books.manage")) return fail("Bạn không có quyền quản lý sách.",403);
  if (method === "POST" && body.action === "receive") {
    const receivedOn=text(body.receivedOn), supplier=text(body.supplier).slice(0,255);
    const rawLines=Array.isArray(body.lines)?body.lines:[{bookId:body.bookId,quantity:body.quantity,unitCost:body.unitCost}];
    const lines=rawLines.map(item=>{const line=item as Body;return {bookId:num(line.bookId),quantity:num(line.quantity),unitCost:num(line.unitCost)}});
    if (!lines.length||lines.length>100||lines.some(line=>!Number.isSafeInteger(line.bookId)||line.bookId<1||!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unitCost)||line.unitCost<0)||!/^[\d]{4}-[\d]{2}-[\d]{2}$/.test(receivedOn)) return fail("Hãy kiểm tra sách, số lượng, giá nhập và ngày nhập của từng dòng.");
    const uniqueBookIds=[...new Set(lines.map(line=>line.bookId))];
    for(const bookId of uniqueBookIds)if(!await row("SELECT id FROM center_books WHERE id=?",[bookId]))return fail("Không tìm thấy sách trong phiếu nhập.",404);
    const receiptCode=`BK-${randomUUID()}`;
    await transaction(async connection=>{
      for(const line of lines){
        await connection.execute("INSERT INTO book_receipts (receipt_code,book_id,quantity,unit_cost,received_on,supplier,received_by) VALUES (?,?,?,?,?,?,?)",[receiptCode,line.bookId,line.quantity,line.unitCost,receivedOn,supplier,access.user.email]);
        await connection.execute("UPDATE center_books SET stock=stock+? WHERE id=?",[line.quantity,line.bookId]);
      }
    });
    return json({ok:true},201);
  }
  if (method === "DELETE" && body.action === "delete_sale") {
    if (access.role !== "admin") return fail("Chỉ Admin được xóa phiếu bán sách.", 403);
    const id=num(body.id);
    const saleCode=text(body.saleCode).slice(0,64);
    if (!Number.isSafeInteger(id)||id<1) return fail("Không tìm thấy phiếu bán.");
    const sale=await row<{bookId:number;quantity:number;saleCode:string}>("SELECT book_id AS bookId, quantity, sale_code AS saleCode FROM book_sales WHERE id=?",[id]);
    if (!sale) return fail("Không tìm thấy phiếu bán.",404);
    const code=saleCode&&sale.saleCode===saleCode?saleCode:"";
    const lines=code?await rows<{bookId:number;quantity:number}>("SELECT book_id AS bookId, quantity FROM book_sales WHERE sale_code=?",[code]):[sale];
    await transaction(async connection=>{
      for(const line of lines)await connection.execute("UPDATE center_books SET stock=stock+? WHERE id=?",[Number(line.quantity),line.bookId]);
      if(code)await connection.execute("DELETE FROM book_sales WHERE sale_code=?",[code]);
      else await connection.execute("DELETE FROM book_sales WHERE id=?",[id]);
    });
    return json({ok:true});
  }
  if (method === "PATCH" && body.action === "update_sale") {
    if (!hasPermission(access,"books.sell")) return fail("Bạn không có quyền sửa phiếu bán sách.",403);
    const id=num(body.id), unitPrice=num(body.unitPrice), buyerName=text(body.buyerName).slice(0,255);
    const paymentMethod=["cash","bank_transfer","card","other"].includes(String(body.paymentMethod))?String(body.paymentMethod):"cash";
    if (!Number.isSafeInteger(id)||id<1||!Number.isSafeInteger(unitPrice)||unitPrice<0) return fail("Đơn giá bán không hợp lệ.");
    const sale=await row<{id:number;saleCode:string}>("SELECT id, sale_code AS saleCode FROM book_sales WHERE id=?",[id]);
    if (!sale) return fail("Không tìm thấy phiếu bán.",404);
    await execute("UPDATE book_sales SET unit_price=? WHERE id=?",[unitPrice,id]);
    if(sale.saleCode)await execute("UPDATE book_sales SET buyer_name=?, payment_method=? WHERE sale_code=?",[buyerName||null,paymentMethod,sale.saleCode]);
    else await execute("UPDATE book_sales SET buyer_name=?, payment_method=? WHERE id=?",[buyerName||null,paymentMethod,id]);
    return json({ok:true});
  }
  if (method === "POST" && body.action === "sell") {
    const buyerName=text(body.buyerName).slice(0,255);
    const paymentMethod=["cash","bank_transfer","card","other"].includes(String(body.paymentMethod))?String(body.paymentMethod):"cash";
    const rawLines=Array.isArray(body.lines)?body.lines:[{bookId:body.bookId,quantity:body.quantity,unitPrice:body.unitPrice}];
    const lines=rawLines.map(item=>{const line=item as Body;return {bookId:num(line.bookId),quantity:num(line.quantity),unitPrice:num(line.unitPrice)};});
    if(!lines.length||lines.length>100||lines.some(line=>!Number.isSafeInteger(line.bookId)||line.bookId<1||!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unitPrice)||line.unitPrice<0))return fail("Sách, số lượng hoặc giá bán không hợp lệ.");
    const needed=new Map<number,number>();
    for(const line of lines)needed.set(line.bookId,(needed.get(line.bookId)??0)+line.quantity);
    for(const [bookId,quantity] of needed){
      const book=await row<{stock:number;title:string}>("SELECT stock, title FROM center_books WHERE id=? AND status='active'",[bookId]);
      if(!book)return fail("Không tìm thấy sách đang bán.",404);
      if(Number(book.stock)<quantity)return fail(`Tồn kho không đủ cho ${book.title}.`,409);
    }
    const saleCode=`BS-${randomUUID().slice(0,8).toUpperCase()}`;
    await transaction(async connection=>{
      for(const [bookId,quantity] of needed){
        const [updated]=await connection.execute("UPDATE center_books SET stock=stock-? WHERE id=? AND stock>=?",[quantity,bookId,quantity]);
        if(Number((updated as {affectedRows:number}).affectedRows)!==1)throw new Error("Tồn kho không đủ để bán.");
      }
      for(const line of lines)await connection.execute("INSERT INTO book_sales (sale_code,book_id,buyer_name,quantity,unit_price,payment_method,sold_by) VALUES (?,?,?,?,?,?,?)",[saleCode,line.bookId,buyerName||null,line.quantity,line.unitPrice,paymentMethod,access.user.email]);
    });
    return json({ok:true,saleCode},201);
  }
  if(!hasPermission(access,"books.manage"))return fail("Bạn không có quyền sửa danh mục sách.",403);
  const title=text(body.title),code=text(body.code),publisher=text(body.publisher),id=num(body.id);
  if(!title||!code||!publisher)return fail("Hãy nhập mã sách, tên sách và nhà xuất bản.");
  if(method==="POST") {
    await execute("INSERT INTO center_books (title,code,publisher,stock,cost_price,sale_price) VALUES (?,?,?,?,?,?)",[title,code,publisher,0,0,0]);
    return json({ok:true},201);
  }
  if(method==="PATCH"&&id>0){await execute("UPDATE center_books SET title=?,code=?,publisher=?,status=? WHERE id=?",[title,code,publisher,body.status==="inactive"?"inactive":"active",id]);return json({ok:true});}
  return fail("Phương thức không được hỗ trợ.",405);
}

async function suppliesApi(access: CenterAccess, method: string, body: Body, url: URL) {
  await execute("CREATE TABLE IF NOT EXISTS office_supplies (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, code VARCHAR(64) NOT NULL DEFAULT '', name VARCHAR(255) NOT NULL, unit VARCHAR(32) NOT NULL DEFAULT 'cái', stock INT NOT NULL DEFAULT 0, status VARCHAR(32) NOT NULL DEFAULT 'active', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY status (status))");
  await execute("CREATE TABLE IF NOT EXISTS office_supply_receipts (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, item_id BIGINT UNSIGNED NOT NULL, quantity INT NOT NULL, unit_cost BIGINT NOT NULL DEFAULT 0, received_on DATE NOT NULL, received_by VARCHAR(320) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY item_date (item_id, received_on))");
  const hasSupplySupplier=await row("SHOW COLUMNS FROM office_supply_receipts LIKE 'supplier'");
  if(!hasSupplySupplier) await execute("ALTER TABLE office_supply_receipts ADD COLUMN supplier VARCHAR(255) NOT NULL DEFAULT ''");
  const hasSupplyReceiptCode=await row("SHOW COLUMNS FROM office_supply_receipts LIKE 'receipt_code'");
  if(!hasSupplyReceiptCode) await execute("ALTER TABLE office_supply_receipts ADD COLUMN receipt_code VARCHAR(64) NOT NULL DEFAULT ''");
  await execute("CREATE TABLE IF NOT EXISTS office_supply_issues (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, item_id BIGINT UNSIGNED NOT NULL, quantity INT NOT NULL, issued_on DATE NOT NULL, recipient VARCHAR(255) NOT NULL DEFAULT '', issued_by VARCHAR(320) NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY item_date (item_id, issued_on))");
  if (method === "GET") {
    if (!hasPermission(access,"supplies.view")) return fail("Bạn không có quyền xem văn phòng phẩm.",403);
    const month=url.searchParams.get("month")||"";
    let monthly: unknown[] = [];
    if (/^\d{4}-\d{2}$/.test(month)) {
      const start=`${month}-01`;
      const [year,mon]=month.split("-").map(Number);
      const end=new Date(Date.UTC(year,mon,1)).toISOString().slice(0,10);
      monthly=await rows("SELECT i.id,i.code,i.name,i.unit,(COALESCE(rb.qty,0)-COALESCE(ib.qty,0)) AS opening,COALESCE(ri.qty,0) AS inbound,COALESCE(oi.qty,0) AS outbound FROM office_supplies i LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM office_supply_receipts WHERE received_on < ? GROUP BY item_id) rb ON rb.item_id=i.id LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM office_supply_issues WHERE issued_on < ? GROUP BY item_id) ib ON ib.item_id=i.id LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM office_supply_receipts WHERE received_on >= ? AND received_on < ? GROUP BY item_id) ri ON ri.item_id=i.id LEFT JOIN (SELECT item_id,SUM(quantity) qty FROM office_supply_issues WHERE issued_on >= ? AND issued_on < ? GROUP BY item_id) oi ON oi.item_id=i.id HAVING opening<>0 OR inbound<>0 OR outbound<>0 ORDER BY i.name",[start,start,start,end,start,end]);
    }
    return json({
      items: await rows("SELECT id,code,name,unit,stock,status FROM office_supplies ORDER BY name"),
      receipts: await rows("SELECT r.id,r.receipt_code AS receiptCode,r.item_id AS itemId,i.name,r.quantity,r.unit_cost AS unitCost,r.received_on AS receivedOn,r.supplier,r.received_by AS receivedBy FROM office_supply_receipts r JOIN office_supplies i ON i.id=r.item_id ORDER BY r.received_on DESC, r.id DESC LIMIT 100"),
      issues: await rows("SELECT s.id,s.item_id AS itemId,i.name,s.quantity,s.issued_on AS issuedOn,s.recipient,s.issued_by AS issuedBy FROM office_supply_issues s JOIN office_supplies i ON i.id=s.item_id ORDER BY s.issued_on DESC, s.id DESC LIMIT 100"),
      monthly,
    });
  }
  if (method === "POST" && body.action === "receive") {
    if (!hasPermission(access,"supplies.receive")) return fail("Bạn không có quyền nhập văn phòng phẩm.",403);
    const receivedOn=text(body.receivedOn), supplier=text(body.supplier).slice(0,255);
    const rawLines=Array.isArray(body.lines)?body.lines:[{itemId:body.itemId,quantity:body.quantity,unitCost:body.unitCost}];
    const lines=rawLines.map(item=>{const line=item as Body;return {itemId:num(line.itemId),quantity:num(line.quantity),unitCost:num(line.unitCost)}});
    if(!lines.length||lines.length>100||lines.some(line=>!Number.isSafeInteger(line.itemId)||line.itemId<1||!Number.isSafeInteger(line.quantity)||line.quantity<1||!Number.isSafeInteger(line.unitCost)||line.unitCost<0)||!/^[\d]{4}-[\d]{2}-[\d]{2}$/.test(receivedOn))return fail("Hãy kiểm tra mặt hàng, số lượng, giá nhập và ngày nhập của từng dòng.");
    const uniqueItemIds=[...new Set(lines.map(line=>line.itemId))];
    for(const itemId of uniqueItemIds)if(!await row("SELECT id FROM office_supplies WHERE id=?",[itemId]))return fail("Không tìm thấy mặt hàng trong phiếu nhập.",404);
    const receiptCode=`VP-${randomUUID()}`;
    await transaction(async connection=>{
      for(const line of lines){
        await connection.execute("INSERT INTO office_supply_receipts (receipt_code,item_id,quantity,unit_cost,received_on,supplier,received_by) VALUES (?,?,?,?,?,?,?)",[receiptCode,line.itemId,line.quantity,line.unitCost,receivedOn,supplier,access.user.email]);
        await connection.execute("UPDATE office_supplies SET stock=stock+? WHERE id=?",[line.quantity,line.itemId]);
      }
    });
    return json({ok:true},201);
  }
  if (method === "POST" && body.action === "issue") {
    if (!hasPermission(access,"supplies.issue")) return fail("Bạn không có quyền xuất văn phòng phẩm.",403);
    const itemId=num(body.itemId), quantity=num(body.quantity), issuedOn=text(body.issuedOn), recipient=text(body.recipient);
    if (!Number.isSafeInteger(itemId)||itemId<1||!Number.isSafeInteger(quantity)||quantity<1||!/^\d{4}-\d{2}-\d{2}$/.test(issuedOn)) return fail("Hãy nhập số lượng và ngày xuất.");
    const item=await row<{stock:number;status:string}>("SELECT stock,status FROM office_supplies WHERE id=?",[itemId]);
    if (!item||item.status!=="active") return fail("Không tìm thấy mặt hàng đang dùng.",404);
    if (Number(item.stock)<quantity) return fail("Tồn kho không đủ để xuất.",409);
    await transaction(async connection=>{
      await connection.execute("UPDATE office_supplies SET stock=stock-? WHERE id=? AND stock>=?",[quantity,itemId,quantity]);
      await connection.execute("INSERT INTO office_supply_issues (item_id,quantity,issued_on,recipient,issued_by) VALUES (?,?,?,?,?)",[itemId,quantity,issuedOn,recipient,access.user.email]);
    });
    return json({ok:true},201);
  }
  if (!hasPermission(access,"supplies.manage")) return fail("Bạn không có quyền sửa danh mục văn phòng phẩm.",403);
  const name=text(body.name), code=text(body.code), unit=text(body.unit)||"cái", id=num(body.id);
  if (!name) return fail("Hãy nhập tên văn phòng phẩm.");
  if (method==="POST") { await execute("INSERT INTO office_supplies (code,name,unit) VALUES (?,?,?)",[code,name,unit]); return json({ok:true},201); }
  if (method==="PATCH"&&id>0) { await execute("UPDATE office_supplies SET code=?,name=?,unit=?,status=? WHERE id=?",[code,name,unit,body.status==="inactive"?"inactive":"active",id]); return json({ok:true}); }
  return fail("Phương thức không được hỗ trợ.",405);
}

async function tableHasColumn(table: string, column: string) {
  return Boolean(await row("SELECT 1 AS ok FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=? LIMIT 1", [table, column]));
}

async function tableExists(table: string) {
  return Boolean(await row("SELECT 1 AS ok FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? LIMIT 1", [table]));
}

async function ensureColumn(table: string, column: string, definition: string) {
  if (!await tableExists(table)) return;
  if (!await tableHasColumn(table, column)) await execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
}

async function ensureRevenueSchema() {
  await execute("CREATE TABLE IF NOT EXISTS tuition_payments (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, tuition_record_id BIGINT UNSIGNED NOT NULL, amount BIGINT NOT NULL, payment_method VARCHAR(32) NOT NULL DEFAULT 'cash', paid_by VARCHAR(320) NOT NULL, paid_by_name VARCHAR(255) NOT NULL DEFAULT '', note VARCHAR(1000) NOT NULL DEFAULT '', paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, KEY tuition_record_id (tuition_record_id), KEY paid_at (paid_at))");
  await ensureColumn("tuition_records", "payment_method", "VARCHAR(32) NOT NULL DEFAULT 'cash'");
  await ensureColumn("tuition_records", "paid_by_name", "VARCHAR(255) NULL");
  await ensureColumn("tuition_records", "paid_by", "VARCHAR(320) NULL");
  await ensureColumn("student_admissions", "referrer_employee_id", "BIGINT UNSIGNED NULL");
}

const revenueAmount = (value: unknown) => Number(value) || 0;

function tuitionPaymentSubquery(paymentMethodExpr: string) {
  return `(SELECT tp.tuition_record_id,tp.amount,tp.payment_method,tp.paid_by_name,tp.paid_at FROM tuition_payments tp WHERE DATE_FORMAT(tp.paid_at,'%Y-%m')=? UNION ALL SELECT tr.id,tr.final_amount,${paymentMethodExpr},COALESCE(tr.paid_by_name,''),tr.paid_at FROM tuition_records tr WHERE tr.status='paid' AND DATE_FORMAT(tr.paid_at,'%Y-%m')=? AND NOT EXISTS (SELECT 1 FROM tuition_payments tpx WHERE tpx.tuition_record_id=tr.id))`;
}

function intakeCourseNameExpr(trAlias = "tr") {
  return `(SELECT c_tr.name FROM courses c_tr WHERE c_tr.id = ${trAlias}.course_id)`;
}

/** Khớp khóa theo id, tên đủ hoặc tiền tố tên (A2 vs KET-A2 cùng dòng thiếu niên). */
function intakeCourseMatchSql(trAlias = "tr") {
  const trName = intakeCourseNameExpr(trAlias);
  return `(
    ${trAlias}.course_id = a.course_id
    OR LOWER(TRIM(${trName})) = LOWER(TRIM(co.name))
    OR (
      CHAR_LENGTH(LOWER(TRIM(co.name))) >= 12
      AND CHAR_LENGTH(LOWER(TRIM(${trName}))) >= 12
      AND LEFT(LOWER(TRIM(co.name)), 18) = LEFT(LOWER(TRIM(${trName})), 18)
    )
  )`;
}

function intakeAdmissionCourseMatchSql(aLaterAlias: string) {
  return `(
    ${aLaterAlias}.course_id = a.course_id
    OR LOWER(TRIM(co_later.name)) = LOWER(TRIM(co.name))
    OR (
      CHAR_LENGTH(LOWER(TRIM(co.name))) >= 12
      AND CHAR_LENGTH(LOWER(TRIM(co_later.name))) >= 12
      AND LEFT(LOWER(TRIM(co.name)), 18) = LEFT(LOWER(TRIM(co_later.name)), 18)
    )
  )`;
}

/** Phiếu học phí thuộc một hồ sơ tiếp nhận (kể cả lập/thu từ màn Học phí chưa gắn tuition_record_id). */
function intakeTuitionScopeSql(trAlias = "tr") {
  return `${trAlias}.student_id = a.student_id
    AND ${intakeCourseMatchSql(trAlias)}
    AND NOT EXISTS (
      SELECT 1 FROM student_admissions a_later
      JOIN courses co_later ON co_later.id = a_later.course_id
      WHERE a_later.student_id = a.student_id
        AND a_later.id > a.id
        AND ${intakeAdmissionCourseMatchSql("a_later")}
        AND a_later.created_at <= ${trAlias}.created_at
    )
    AND (
      ${trAlias}.created_at >= a.created_at
      OR (a.tuition_record_id IS NOT NULL AND ${trAlias}.id <= a.tuition_record_id)
      OR EXISTS (
        SELECT 1 FROM tuition_payments tp_att
        WHERE tp_att.tuition_record_id = ${trAlias}.id AND tp_att.paid_at >= a.created_at
      )
      OR (
        ${trAlias}.status = 'paid'
        AND ${trAlias}.paid_at IS NOT NULL
        AND ${trAlias}.paid_at >= a.created_at
        AND NOT EXISTS (SELECT 1 FROM tuition_payments tp0 WHERE tp0.tuition_record_id = ${trAlias}.id)
      )
    )`;
}

function intakeRecordPaidSql(trAlias = "tr") {
  return `IF(
    ${trAlias}.created_at >= a.created_at OR (a.tuition_record_id IS NOT NULL AND ${trAlias}.id <= a.tuition_record_id),
    IF(COALESCE(pay_agg.pay_cnt, 0) > 0, pay_agg.pay_sum, IF(${trAlias}.status = 'paid', ${trAlias}.final_amount, 0)),
    COALESCE((
      SELECT SUM(tp_ep.amount) FROM tuition_payments tp_ep
      WHERE tp_ep.tuition_record_id = ${trAlias}.id AND tp_ep.paid_at >= a.created_at
    ), 0)
    + IF(
      ${trAlias}.status = 'paid'
      AND ${trAlias}.paid_at IS NOT NULL
      AND ${trAlias}.paid_at >= a.created_at
      AND NOT EXISTS (SELECT 1 FROM tuition_payments tp_leg WHERE tp_leg.tuition_record_id = ${trAlias}.id),
      ${trAlias}.final_amount,
      0
    )
  )`;
}

async function admissionReport(access: CenterAccess, url: URL) {
  if (!hasPermission(access, "reception.view")) return fail("Bạn không có quyền xem báo cáo tiếp nhận.", 403);
  const today = dateInVietnam();
  let from = url.searchParams.get("from") || `${today.slice(0, 7)}-01`;
  let to = url.searchParams.get("to") || today;
  if (!validDate(from) || !validDate(to)) return fail("Khoảng ngày không hợp lệ.");
  if (from > to) return fail("Từ ngày không được sau đến ngày.");
  await ensureRevenueSchema();
  const raw = await rows<{
    id: number;
    receivedDate: string;
    studentCode: string;
    studentName: string;
    studentPhone: string;
    courseName: string;
    referrerName: string;
    status: string;
    paidAmount: unknown;
  }>(`SELECT a.id,
    DATE(a.created_at) AS receivedDate,
    s.code AS studentCode,
    s.full_name AS studentName,
    COALESCE(s.phone,'') AS studentPhone,
    co.name AS courseName,
    COALESCE(ref.full_name,'Chưa ghi người tiếp nhận') AS referrerName,
    a.status,
    COALESCE((
      SELECT SUM(${intakeRecordPaidSql("tr")})
      FROM tuition_records tr
      LEFT JOIN (
        SELECT tuition_record_id, COUNT(*) AS pay_cnt, SUM(amount) AS pay_sum
        FROM tuition_payments
        GROUP BY tuition_record_id
      ) pay_agg ON pay_agg.tuition_record_id = tr.id
      WHERE ${intakeTuitionScopeSql("tr")}
    ), 0) AS paidAmount
  FROM student_admissions a
  JOIN students s ON s.id = a.student_id
  JOIN courses co ON co.id = a.course_id
  LEFT JOIN employees ref ON ref.id = a.referrer_employee_id
  WHERE DATE(a.created_at) BETWEEN ? AND ?
  ORDER BY a.created_at DESC, a.id DESC`, [from, to]);
  const admissions = raw.map(item => {
    const paidAmount = revenueAmount(item.paidAmount);
    return {
      id: Number(item.id),
      receivedDate: String(item.receivedDate ?? "").slice(0, 10),
      studentCode: String(item.studentCode ?? ""),
      studentName: String(item.studentName ?? ""),
      studentPhone: String(item.studentPhone ?? ""),
      courseName: String(item.courseName ?? ""),
      referrerName: String(item.referrerName ?? "Chưa ghi người tiếp nhận"),
      status: String(item.status ?? ""),
      paidAmount,
    };
  });
  const summary = admissions.reduce(
    (acc, row) => ({
      count: acc.count + 1,
      paidAmount: acc.paidAmount + row.paidAmount,
    }),
    { count: 0, paidAmount: 0 },
  );
  return json({ from, to, admissions, summary });
}

async function revenueReport(access: CenterAccess, url: URL) {
  if(!hasPermission(access,"revenue.view"))return fail("Bạn không có quyền xem báo cáo doanh thu.",403);
  const month=url.searchParams.get("month")||dateInVietnam().slice(0,7);
  if(!/^\d{4}-\d{2}$/.test(month))return fail("Tháng báo cáo không hợp lệ.");
  await ensureRevenueSchema();
  const hasAdmissions=await tableExists("student_admissions");
  const hasPaymentMethod=await tableHasColumn("tuition_records","payment_method");
  const paymentMethodExpr=hasPaymentMethod?"COALESCE(tr.payment_method,'cash')":"'cash'";
  const paymentSubquery=tuitionPaymentSubquery(paymentMethodExpr);
  const paymentValues=[month,month];
  const classKey=hasAdmissions?"COALESCE(tr.class_id,a.class_id)":"tr.class_id";
  const admissionJoin=hasAdmissions?"LEFT JOIN student_admissions a ON a.tuition_record_id=tr.id":"";
  const paidDayExpr="DATE_FORMAT(p.paid_at,'%Y-%m-%d')";
  const tuitionSql=`SELECT ${classKey} AS classId,MAX(c.name) AS className,p.paid_by_name AS employeeName,p.payment_method AS paymentMethod,${paidDayExpr} AS paidDate,COUNT(*) AS receipts,SUM(p.amount) AS revenue FROM ${paymentSubquery} p JOIN tuition_records tr ON tr.id=p.tuition_record_id ${admissionJoin} LEFT JOIN center_classes c ON c.id=${classKey} GROUP BY ${classKey},p.paid_by_name,p.payment_method,${paidDayExpr} ORDER BY ${paidDayExpr} DESC,p.payment_method,p.paid_by_name`;

  let tuition: Array<Record<string, unknown>>;
  try {
    tuition=await rows(tuitionSql,paymentValues);
  } catch {
    const fallbackMethod=hasPaymentMethod?"COALESCE(tr.payment_method,'cash')":"'cash'";
    const legacyPaidDay="DATE_FORMAT(tr.paid_at,'%Y-%m-%d')";
    const legacyGroupPayment=hasPaymentMethod?`${fallbackMethod},`:"";
    tuition=await rows(`SELECT ${classKey} AS classId,MAX(c.name) AS className,COALESCE(tr.paid_by_name,'') AS employeeName,${fallbackMethod} AS paymentMethod,${legacyPaidDay} AS paidDate,COUNT(*) AS receipts,SUM(tr.final_amount) AS revenue FROM tuition_records tr ${admissionJoin} LEFT JOIN center_classes c ON c.id=${classKey} WHERE tr.status='paid' AND DATE_FORMAT(tr.paid_at,'%Y-%m')=? GROUP BY ${classKey},COALESCE(tr.paid_by_name,''),${legacyGroupPayment}${legacyPaidDay} ORDER BY ${legacyPaidDay} DESC`,[month]);
  }

  let byReferrer: Array<Record<string, unknown>>=[];
  if(hasAdmissions&&await tableHasColumn("student_admissions","referrer_employee_id")) {
    try {
      byReferrer=await rows(`SELECT COALESCE(a.referrer_employee_id,0) AS referrerEmployeeId,COALESCE(MAX(ref.full_name),'Chưa ghi người tiếp nhận') AS referrerName,COUNT(*) AS receipts,COUNT(DISTINCT tr.student_id) AS students,SUM(p.amount) AS revenue FROM ${paymentSubquery} p JOIN tuition_records tr ON tr.id=p.tuition_record_id LEFT JOIN student_admissions a ON a.tuition_record_id=tr.id LEFT JOIN employees ref ON ref.id=a.referrer_employee_id GROUP BY COALESCE(a.referrer_employee_id,0) ORDER BY SUM(p.amount) DESC`,paymentValues);
    } catch {
      byReferrer=await rows(`SELECT COALESCE(a.referrer_employee_id,0) AS referrerEmployeeId,COALESCE(MAX(ref.full_name),'Chưa ghi người tiếp nhận') AS referrerName,COUNT(*) AS receipts,COUNT(DISTINCT tr.student_id) AS students,SUM(tr.final_amount) AS revenue FROM tuition_records tr LEFT JOIN student_admissions a ON a.tuition_record_id=tr.id LEFT JOIN employees ref ON ref.id=a.referrer_employee_id WHERE tr.status='paid' AND DATE_FORMAT(tr.paid_at,'%Y-%m')=? GROUP BY COALESCE(a.referrer_employee_id,0) ORDER BY SUM(tr.final_amount) DESC`,[month]);
    }
  }

  let books: { revenue: unknown; grossProfit: unknown } | null=null;
  if(await tableExists("book_sales")&&await tableExists("center_books")) {
    books=await row("SELECT COALESCE(SUM(s.quantity*s.unit_price),0) AS revenue,COALESCE(SUM(s.quantity*(s.unit_price-b.cost_price)),0) AS grossProfit FROM book_sales s JOIN center_books b ON b.id=s.book_id WHERE DATE_FORMAT(s.sold_at,'%Y-%m')=?",[month]);
  }

  return json({
    month,
    tuition: tuition.map(item => ({
      classId: item.classId == null ? null : Number(item.classId),
      className: item.className == null ? null : String(item.className),
      employeeName: item.employeeName == null || item.employeeName === "" ? null : String(item.employeeName),
      paymentMethod: String(item.paymentMethod ?? "cash"),
      paidDate: String(item.paidDate ?? ""),
      receipts: revenueAmount(item.receipts),
      revenue: revenueAmount(item.revenue),
    })),
    byReferrer: byReferrer.map(item => ({
      referrerEmployeeId: Number(item.referrerEmployeeId) || 0,
      referrerName: String(item.referrerName ?? "Chưa ghi người tiếp nhận"),
      receipts: revenueAmount(item.receipts),
      students: revenueAmount(item.students),
      revenue: revenueAmount(item.revenue),
    })),
    bookRevenue: revenueAmount(books?.revenue),
    bookGrossProfit: revenueAmount(books?.grossProfit),
  });
}

async function entranceExamsApi(access: CenterAccess, method: string, body: Body, url: URL) {
  await ensureEntranceTestSchema();
  const canManage = hasPermission(access, "entrance_exam.manage");
  const canView = hasPermission(access, "entrance_exam.view") || canManage;
  if (!canView) return fail("Bạn không có quyền xem đề test đầu vào.", 403);
  const examId = num(url.searchParams.get("examId") || body.examId);
  if (method === "GET") {
    if (examId > 0) {
      const bundle = await loadExamBundle(examId, canManage);
      if (!bundle) return fail("Không tìm thấy đề thi.", 404);
      return json({ exam: bundle });
    }
    const list = await rows("SELECT e.id,e.code,e.title,e.status,e.listening_minutes AS listeningMinutes,e.reading_minutes AS readingMinutes,e.speaking_minutes AS speakingMinutes,(SELECT COUNT(*) FROM entrance_exam_parts p WHERE p.exam_id=e.id) AS partCount,(SELECT COUNT(*) FROM entrance_exam_questions q JOIN entrance_exam_parts p ON p.id=q.part_id WHERE p.exam_id=e.id) AS questionCount,(SELECT COUNT(*) FROM courses c WHERE c.entrance_exam_id=e.id) AS linkedCourseCount FROM entrance_exams e ORDER BY e.id DESC");
    return json({ exams: list });
  }
  if (!canManage) return fail("Bạn không có quyền sửa đề test đầu vào.", 403);
  if (method === "DELETE") {
    const id = num(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu mã đề thi.");
    await transaction(async connection => {
      const parts = await rows<{ id: number }>("SELECT id FROM entrance_exam_parts WHERE exam_id=?", [id]);
      const partIds = parts.map(part => part.id);
      if (partIds.length) await connection.execute(`DELETE FROM entrance_exam_questions WHERE part_id IN (${partIds.map(() => "?").join(",")})`, partIds);
      await connection.execute("DELETE FROM entrance_exam_parts WHERE exam_id=?", [id]);
      await connection.execute("UPDATE courses SET entrance_exam_id=NULL WHERE entrance_exam_id=?", [id]);
      await connection.execute("DELETE FROM entrance_exams WHERE id=?", [id]);
    });
    return json({ ok: true });
  }
  if (method === "POST" && body.action === "upload_part_audio") {
    const partId = num(body.partId);
    const base64 = String(body.audioData ?? "");
    if (!Number.isSafeInteger(partId) || partId < 1 || !base64) return fail("Thiếu phần thi hoặc file audio.");
    const ext = inferMediaExtension(base64, "webm", text(body.originalName));
    const filename = `part-${partId}-${Date.now()}.${ext}`;
    const audioPath = await saveBase64Media("audio", filename, base64);
    await execute("UPDATE entrance_exam_parts SET audio_path=? WHERE id=?", [audioPath, partId]);
    return json({ ok: true, audioPath });
  }
  if (method === "POST" && (body.action === "add_part_bundle" || body.action === "add_listening_part")) {
    const parentExamId = num(body.examId || examId);
    const skill = body.action === "add_listening_part" ? "listening" : String(body.skill || "reading");
    const base64 = String(body.audioData ?? "");
    const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
    if (!Number.isSafeInteger(parentExamId) || parentExamId < 1) return fail("Thiếu đề thi.");
    if (!["listening", "reading", "writing", "speaking"].includes(skill)) return fail("Kỹ năng phần thi không hợp lệ.");
    if (skill === "listening" && !base64) return fail("Phần nghe cần một file audio cho tất cả câu hỏi.");
    if (!rawQuestions.length) return fail("Thêm ít nhất một câu hỏi trong phần.");
    const questions = rawQuestions
      .map((item, index) => {
        const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
        const questionType = ["mcq", "matching", "fill", "writing", "speaking"].includes(String(row.questionType)) ? String(row.questionType) : "mcq";
        const options = Array.isArray(row.options) ? row.options : [];
        const prompt = text(row.prompt);
        const clozeChoice = questionType === "fill" && options.length > 0;
        if (!prompt && !clozeChoice) return null;
        return {
          questionNumber: num(row.questionNumber) || index + 1,
          questionType,
          prompt,
          points: num(row.points) || 1,
          options,
          correctAnswer: text(row.correctAnswer),
          minWords: num(row.minWords) || 0,
          maxWords: num(row.maxWords) || 0,
          maxRecordSeconds: num(row.maxRecordSeconds) || 120,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (!questions.length) return fail("Thêm câu có nội dung, hoặc điền từ kèm lựa chọn A/B/C.");
    const partId = await transaction(async connection => {
      const sharedOptions = JSON.stringify(body.sharedOptions ?? []);
      const [partResult] = await connection.execute(
        "INSERT INTO entrance_exam_parts (exam_id,skill,part_number,title,instructions,stimulus,shared_options,sort_order) VALUES (?,?,?,?,?,?,?,?)",
        [parentExamId,skill,num(body.partNumber) || 1,text(body.title),text(body.instructions),text(body.stimulus),sharedOptions,num(body.sortOrder) || 0],
      );
      const newPartId = Number((partResult as { insertId: number }).insertId);
      if (skill === "listening" && base64) {
        const ext = inferMediaExtension(base64, "webm", text(body.audioFileName));
        const audioPath = await saveBase64Media("audio", `part-${newPartId}-${Date.now()}.${ext}`, base64);
        await connection.execute("UPDATE entrance_exam_parts SET audio_path=? WHERE id=?", [audioPath,newPartId]);
      }
      for (const question of questions) {
        await connection.execute(
          "INSERT INTO entrance_exam_questions (part_id,question_number,question_type,prompt,points,options_json,correct_answer,min_words,max_words,max_record_seconds,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
          [newPartId,question.questionNumber,question.questionType,question.prompt,question.points,JSON.stringify(question.options),question.correctAnswer,question.minWords,question.maxWords,question.maxRecordSeconds,question.questionNumber],
        );
      }
      return newPartId;
    });
    return json({ partId, questionCount: questions.length }, 201);
  }
  if (method === "POST" && body.action === "add_part") {
    return fail("Dùng form «Thêm phần thi» để tạo part kèm nhiều câu hỏi (action add_part_bundle).", 400);
  }
  if (method === "POST" && body.action === "add_question") {
    const partId = num(body.partId);
    if (!Number.isSafeInteger(partId) || partId < 1) return fail("Thiếu phần thi.");
    const questionType = ["mcq", "matching", "fill", "writing", "speaking"].includes(String(body.questionType)) ? String(body.questionType) : "mcq";
    const result = await execute("INSERT INTO entrance_exam_questions (part_id,question_number,question_type,prompt,points,options_json,correct_answer,min_words,max_words,max_record_seconds,sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?)", [partId,num(body.questionNumber) || 1,questionType,text(body.prompt),num(body.points) || 1,JSON.stringify(body.options ?? []),text(body.correctAnswer),num(body.minWords) || 0,num(body.maxWords) || 0,num(body.maxRecordSeconds) || 120,num(body.sortOrder) || 0]);
    return json({ id: result.insertId }, 201);
  }
  if (method === "POST") {
    const title = text(body.title);
    if (!title) return fail("Vui lòng nhập tên đề thi.");
    const code = text(body.code) || `DE-${Date.now().toString(36).toUpperCase()}`;
    const result = await execute("INSERT INTO entrance_exams (code,title,course_id,status,listening_minutes,reading_minutes,speaking_minutes,note) VALUES (?,?,NULL,?,?,?,?,?)", [code,title,body.status === "inactive" ? "inactive" : "active",num(body.listeningMinutes) || 30,num(body.readingMinutes) || 35,num(body.speakingMinutes) || num(body.speakingSeconds) || 2,text(body.note)]);
    return json({ id: result.insertId, code }, 201);
  }
  if (method === "PATCH") {
    if (body.action === "update_exam") {
      const id = num(body.id);
      if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu mã đề thi.");
      await execute("UPDATE entrance_exams SET title=?,status=?,listening_minutes=?,reading_minutes=?,speaking_minutes=?,note=? WHERE id=?", [text(body.title),body.status === "inactive" ? "inactive" : "active",num(body.listeningMinutes) || 30,num(body.readingMinutes) || 35,num(body.speakingMinutes) || num(body.speakingSeconds) || 2,text(body.note),id]);
      return json({ ok: true });
    }
    if (body.action === "update_part") {
      const id = num(body.id);
      if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu phần thi.");
      await execute("UPDATE entrance_exam_parts SET skill=?,part_number=?,title=?,instructions=?,stimulus=?,shared_options=?,sort_order=? WHERE id=?", [String(body.skill || "reading"),num(body.partNumber) || 1,text(body.title),text(body.instructions),text(body.stimulus),JSON.stringify(body.sharedOptions ?? []),num(body.sortOrder) || 0,id]);
      return json({ ok: true });
    }
    if (body.action === "update_question") {
      const id = num(body.id);
      if (!Number.isSafeInteger(id) || id < 1) return fail("Thiếu câu hỏi.");
      const questionType = ["mcq", "matching", "fill", "writing", "speaking"].includes(String(body.questionType)) ? String(body.questionType) : "mcq";
      await execute("UPDATE entrance_exam_questions SET question_number=?,question_type=?,prompt=?,points=?,options_json=?,correct_answer=?,min_words=?,max_words=?,max_record_seconds=?,sort_order=? WHERE id=?", [num(body.questionNumber) || 1,questionType,text(body.prompt),num(body.points) || 1,JSON.stringify(body.options ?? []),text(body.correctAnswer),num(body.minWords) || 0,num(body.maxWords) || 0,num(body.maxRecordSeconds) || 120,num(body.sortOrder) || 0,id]);
      return json({ ok: true });
    }
    return fail("Thao tác không hợp lệ.", 400);
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

async function resolveAdmissionExamId(courseId: number, pickedExamId: number) {
  const examLink = await row<{ examId: number }>("SELECT entrance_exam_id AS examId FROM courses WHERE id=? LIMIT 1", [courseId]);
  let examId = Number(examLink?.examId) || 0;
  if (!examId && pickedExamId > 0) examId = pickedExamId;
  return examId;
}

async function entranceTestsApi(access: CenterAccess, method: string, body: Body, url: URL) {
  await ensureEntranceTestSchema();
  const admissionId = num(url.searchParams.get("admissionId") || body.admissionId);
  const attemptId = num(url.searchParams.get("attemptId") || body.attemptId);
  const includeAnswers = hasPermission(access, "entrance_test.manage") && url.searchParams.get("review") === "1";
  if (method === "GET") {
    if (!hasPermission(access, "entrance_test.view") && !hasPermission(access, "entrance_test.manage")) return fail("Bạn không có quyền xem bài test.", 403);
    let attempt = attemptId > 0
      ? await row("SELECT id,admission_id AS admissionId,exam_id AS examId,student_id AS studentId,status,auto_score AS autoScore,manual_score AS manualScore,max_auto_score AS maxAutoScore,started_at AS startedAt,submitted_at AS submittedAt,review_note AS reviewNote FROM entrance_test_attempts WHERE id=? LIMIT 1", [attemptId])
      : admissionId > 0
        ? await row("SELECT id,admission_id AS admissionId,exam_id AS examId,student_id AS studentId,status,auto_score AS autoScore,manual_score AS manualScore,max_auto_score AS maxAutoScore,started_at AS startedAt,submitted_at AS submittedAt,review_note AS reviewNote FROM entrance_test_attempts WHERE admission_id=? LIMIT 1", [admissionId])
        : null;
    if (!attempt && admissionId > 0) {
      const admission = await row<{ courseId: number; courseName: string }>(
        "SELECT a.course_id AS courseId,co.name AS courseName FROM student_admissions a JOIN courses co ON co.id=a.course_id WHERE a.id=? LIMIT 1",
        [admissionId],
      );
      const examLink = admission ? await row<{ examId: number }>("SELECT COALESCE(c.entrance_exam_id,0) AS examId FROM courses c WHERE c.id=? LIMIT 1", [admission.courseId]) : null;
      const previewExamId = num(url.searchParams.get("examId")) || Number(examLink?.examId) || 0;
      const canOperate = hasPermission(access, "entrance_test.manage");
      const examList = canOperate
        ? await rows<{ id: number; title: string; code: string }>("SELECT id,title,code FROM entrance_exams WHERE status='active' ORDER BY id DESC")
        : [];
      return json({
        attempt: null,
        exam: previewExamId > 0 ? await loadExamBundle(previewExamId, includeAnswers) : null,
        courseId: admission?.courseId ?? 0,
        courseName: admission?.courseName ?? "",
        courseExamId: Number(examLink?.examId) || 0,
        examOptions: examList,
      });
    }
    if (!attempt) return fail("Không tìm thấy bài làm.", 404);
    const exam = await loadExamBundle(Number(attempt.examId), includeAnswers);
    const answers = await rows("SELECT question_id AS questionId,answer_key AS answerKey,answer_text AS answerText,audio_path AS audioPath,is_correct AS isCorrect,points_awarded AS pointsAwarded FROM entrance_test_answers WHERE attempt_id=?", [attempt.id]);
    return json({ attempt, exam, answers });
  }
  if (!hasPermission(access, "entrance_test.manage")) return fail("Bạn không có quyền vận hành bài test đầu vào.", 403);
  if (method === "POST" && body.action === "start") {
    if (!Number.isSafeInteger(admissionId) || admissionId < 1) return fail("Thiếu hồ sơ tiếp nhận.");
    const admission = await row<{ studentId: number; courseId: number; status: string }>("SELECT student_id AS studentId,course_id AS courseId,status FROM student_admissions WHERE id=? LIMIT 1", [admissionId]);
    if (!admission) return fail("Không tìm thấy hồ sơ tiếp nhận.", 404);
    if (admission.status !== "waiting_test") return fail("Hồ sơ không còn ở bước test đầu vào.", 409);
    const examId = await resolveAdmissionExamId(admission.courseId, num(body.examId));
    if (!examId) return fail("Chọn đề test (khóa học chưa gắn đề mặc định).", 409);
    const examExists = await row("SELECT id FROM entrance_exams WHERE id=? LIMIT 1", [examId]);
    if (!examExists) return fail("Đề test không tồn tại.", 404);
    const existing = await row("SELECT id FROM entrance_test_attempts WHERE admission_id=? LIMIT 1", [admissionId]);
    if (existing) return json({ attemptId: Number(existing.id), resumed: true });
    const bundle = await loadExamBundle(examId, true);
    const maxAuto = bundle?.parts.flatMap(part => part.questions).filter(q => q.questionType !== "writing" && q.questionType !== "speaking").reduce((sum, q) => sum + q.points, 0) ?? 0;
    const result = await execute("INSERT INTO entrance_test_attempts (admission_id,exam_id,student_id,max_auto_score) VALUES (?,?,?,?)", [admissionId,examId,admission.studentId,maxAuto]);
    return json({ attemptId: result.insertId }, 201);
  }
  if (method === "POST" && body.action === "new_attempt") {
    if (!Number.isSafeInteger(admissionId) || admissionId < 1) return fail("Thiếu hồ sơ tiếp nhận.");
    const admission = await row<{ studentId: number; courseId: number; status: string }>("SELECT student_id AS studentId,course_id AS courseId,status FROM student_admissions WHERE id=? LIMIT 1", [admissionId]);
    if (!admission) return fail("Không tìm thấy hồ sơ tiếp nhận.", 404);
    if (admission.status !== "waiting_test") return fail("Chỉ tạo bài test mới khi hồ sơ đang chờ test đầu vào.", 409);
    let finalExamId = await resolveAdmissionExamId(admission.courseId, num(body.examId));
    if (!finalExamId) {
      const prior = await row<{ examId: number }>("SELECT exam_id AS examId FROM entrance_test_attempts WHERE admission_id=? LIMIT 1", [admissionId]);
      finalExamId = Number(prior?.examId) || 0;
    }
    if (!finalExamId) return fail("Chọn đề test trước khi làm bài mới.", 409);
    const bundle = await loadExamBundle(finalExamId, true);
    if (!bundle) return fail("Đề test không tồn tại.", 404);
    const maxAuto = bundle.parts.flatMap(part => part.questions).filter(q => q.questionType !== "writing" && q.questionType !== "speaking").reduce((sum, q) => sum + q.points, 0);
    const newAttemptId = await transaction(async connection => {
      const [oldRows] = await connection.execute("SELECT id FROM entrance_test_attempts WHERE admission_id=?", [admissionId]);
      const oldId = Number((oldRows as { id: number }[])[0]?.id) || 0;
      if (oldId) {
        await connection.execute("DELETE FROM entrance_test_answers WHERE attempt_id=?", [oldId]);
        await connection.execute("DELETE FROM entrance_test_attempts WHERE id=?", [oldId]);
      }
      const [insert] = await connection.execute(
        "INSERT INTO entrance_test_attempts (admission_id,exam_id,student_id,max_auto_score) VALUES (?,?,?,?)",
        [admissionId, finalExamId, admission.studentId, maxAuto],
      );
      return Number((insert as { insertId: number }).insertId);
    });
    return json({ attemptId: newAttemptId }, 201);
  }
  if (method === "POST" && body.action === "save_answer") {
    const currentAttemptId = num(body.attemptId);
    const questionId = num(body.questionId);
    if (!Number.isSafeInteger(currentAttemptId) || !Number.isSafeInteger(questionId)) return fail("Thiếu bài làm hoặc câu hỏi.");
    const attempt = await row<{ status: string }>("SELECT status FROM entrance_test_attempts WHERE id=? LIMIT 1", [currentAttemptId]);
    if (!attempt || attempt.status !== "in_progress") return fail("Bài làm đã nộp hoặc không tồn tại.", 409);
    let audioPath = "";
    if (body.audioData) {
      audioPath = await saveBase64Media(`recordings/${currentAttemptId}`, `q-${questionId}-${Date.now()}.webm`, String(body.audioData));
    }
    await execute("INSERT INTO entrance_test_answers (attempt_id,question_id,answer_key,answer_text,audio_path) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE answer_key=VALUES(answer_key),answer_text=VALUES(answer_text),audio_path=IF(VALUES(audio_path)='',audio_path,VALUES(audio_path))", [currentAttemptId,questionId,text(body.answerKey),text(body.answerText),audioPath]);
    return json({ ok: true, audioPath: audioPath || undefined });
  }
  if (method === "POST" && body.action === "submit") {
    const currentAttemptId = num(body.attemptId);
    const attempt = await row<{ id: number; admissionId: number; examId: number; status: string }>("SELECT id,admission_id AS admissionId,exam_id AS examId,status FROM entrance_test_attempts WHERE id=? LIMIT 1", [currentAttemptId]);
    if (!attempt || attempt.status !== "in_progress") return fail("Bài làm đã nộp hoặc không tồn tại.", 409);
    const bundle = await loadExamBundle(Number(attempt.examId), true);
    if (!bundle) return fail("Không tìm thấy đề thi.", 404);
    const answers = await rows<{ questionId: number; answerKey: string; answerText: string }>("SELECT question_id AS questionId,answer_key AS answerKey,answer_text AS answerText FROM entrance_test_answers WHERE attempt_id=?", [currentAttemptId]);
    const answerMap = new Map(answers.map(item => [Number(item.questionId), item]));
    let autoScore = 0;
    for (const part of bundle.parts) {
      for (const question of part.questions) {
        const saved = answerMap.get(question.id);
        const graded = gradeStructuredAnswer(question.questionType as QuestionType, question.correctAnswer, saved?.answerKey ?? "", saved?.answerText ?? "", question.points);
        autoScore += graded.pointsAwarded;
        await execute("UPDATE entrance_test_answers SET is_correct=?,points_awarded=? WHERE attempt_id=? AND question_id=?", [graded.isCorrect === null ? null : graded.isCorrect ? 1 : 0,graded.pointsAwarded,currentAttemptId,question.id]);
      }
    }
    await execute("UPDATE entrance_test_attempts SET status='submitted',auto_score=?,submitted_at=CURRENT_TIMESTAMP WHERE id=?", [autoScore,currentAttemptId]);
    return json({ ok: true, autoScore });
  }
  if (method === "PATCH" && body.action === "link_course_exam") {
    const courseId = num(body.courseId);
    const examId = num(body.examId);
    if (!Number.isSafeInteger(courseId) || courseId < 1) return fail("Thiếu khóa học.");
    if (!Number.isSafeInteger(examId) || examId < 1) return fail("Chọn đề test.");
    const courseRow = await row("SELECT id FROM courses WHERE id=? LIMIT 1", [courseId]);
    if (!courseRow) return fail("Không tìm thấy khóa học.", 404);
    const examRow = await row("SELECT id FROM entrance_exams WHERE id=? LIMIT 1", [examId]);
    if (!examRow) return fail("Không tìm thấy đề thi.", 404);
    await execute("UPDATE courses SET entrance_exam_id=? WHERE id=?", [examId, courseId]);
    return json({ ok: true });
  }
  if (method === "PATCH" && body.action === "review") {
    const currentAttemptId = num(body.attemptId);
    if (!Number.isSafeInteger(currentAttemptId) || currentAttemptId < 1) return fail("Thiếu bài làm.");
    const manualScore = Number(body.manualScore);
    if (!Number.isFinite(manualScore) || manualScore < 0) return fail("Điểm chấm tay không hợp lệ.");
    const advance = body.advanceAdmission === true;
    await transaction(async connection => {
      await connection.execute("UPDATE entrance_test_attempts SET manual_score=?,review_note=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=?,status='reviewed' WHERE id=?", [manualScore,text(body.reviewNote),access.user.email,currentAttemptId]);
      if (advance) {
        const attempt = await row<{ admissionId: number }>("SELECT admission_id AS admissionId FROM entrance_test_attempts WHERE id=? LIMIT 1", [currentAttemptId]);
        if (attempt) await connection.execute("UPDATE student_admissions SET status='waiting_payment',tested_at=CURRENT_TIMESTAMP WHERE id=? AND status='waiting_test'", [attempt.admissionId]);
      }
    });
    return json({ ok: true });
  }
  return fail("Phương thức không được hỗ trợ.", 405);
}

async function ensureWorkTypes() {
  await execute("CREATE TABLE IF NOT EXISTS work_types (id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, code VARCHAR(32) NOT NULL UNIQUE, name VARCHAR(80) NOT NULL, status VARCHAR(32) NOT NULL DEFAULT 'active', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)");
  await execute("INSERT IGNORE INTO work_types (code,name) VALUES ('consulting','Tư vấn'),('assistant','Trợ giảng'),('lead_teacher','Dạy chính')");
  return rows<{code:string;name:string}>("SELECT code,name FROM work_types WHERE status='active' ORDER BY id");
}

async function workAssignmentsApi(access: CenterAccess, method: string, body: Body, url: URL) {
  const workTypes = await ensureWorkTypes();
  const allowedTypes = new Set(workTypes.map(item => item.code));
  const base = "SELECT w.id,w.employee_id AS employeeId,e.full_name AS employeeName,e.position,w.class_id AS classId,c.name AS className,w.work_date AS workDate,w.start_time AS startTime,w.end_time AS endTime,w.assignment_type AS assignmentType,w.note FROM work_assignments w JOIN employees e ON e.id=w.employee_id LEFT JOIN center_classes c ON c.id=w.class_id";
  if(method==="GET") {
    const month=url.searchParams.get("month");
    if(month) {
      const match=/^(\d{4})-(\d{2})$/.exec(month);
      if(!match||Number(match[2])<1||Number(match[2])>12)return fail("Tháng làm việc không hợp lệ.");
      const nextMonth=Number(match[2])===12?`${Number(match[1])+1}-01`:`${match[1]}-${String(Number(match[2])+1).padStart(2,"0")}`;
      const start=`${month}-01`;
      const assignments=access.role==="teacher"
        ? await rows(`${base} WHERE w.employee_id=? AND w.work_date>=? AND w.work_date<? ORDER BY w.work_date,w.start_time`,[access.employeeId,start,nextMonth+"-01"])
        : await rows(`${base} WHERE w.work_date>=? AND w.work_date<? ORDER BY w.work_date,w.start_time,e.full_name`,[start,nextMonth+"-01"]);
      return json({assignments,workTypes,month});
    }
    const date=url.searchParams.get("date")||dateInVietnam();
    if(!validDate(date))return fail("Ngày làm việc không hợp lệ.");
    const assignments=access.role==="teacher"
      ? await rows(`${base} WHERE w.employee_id=? AND w.work_date=? ORDER BY w.start_time`,[access.employeeId,date])
      : await rows(`${base} WHERE w.work_date=? ORDER BY w.start_time,e.full_name`,[date]);
    return json({assignments,workTypes,date});
  }
  if(method==="POST"&&body.action==="create_type"){
    if(!hasPermission(access,"work_types.manage"))return fail("Bạn không có quyền quản lý danh mục loại công việc.",403);
    const name=text(body.name).slice(0,80);
    if(name.length<2)return fail("Hãy nhập tên loại công việc.");
    const base=name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/đ/g,"d").replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"").slice(0,24)||"loai";
    let code=base, n=2;
    while(await row("SELECT id FROM work_types WHERE code=?",[code]))code=(base.slice(0,20)+"_"+n++).slice(0,32);
    await execute("INSERT INTO work_types (code,name) VALUES (?,?)",[code,name]);
    return json({code,name},201);
  }
  if(!hasPermission(access,"work_schedule.manage"))return fail("Bạn không có quyền phân công lịch làm việc.",403);
  if(method==="POST"&&Array.isArray(body.assignments)) {
    const items=body.assignments as Body[];
    if(!items.length)return fail("Hãy chọn ít nhất một ngày để phân công.");
    const staged=new Set<string>();
    const parsed: {employeeId:number;classId:number|null;workDate:string;startTime:string;endTime:string;assignmentType:string;note:string}[]=[];
    for(const item of items) {
      const employeeId=num(item.employeeId),classId=num(item.classId)||null,workDate=text(item.workDate),startTime=text(item.startTime),endTime=text(item.endTime),assignmentType=text(item.assignmentType),note=text(item.note);
      if(!Number.isSafeInteger(employeeId)||employeeId<1||!validDate(workDate)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)||startTime>=endTime||!allowedTypes.has(assignmentType))return fail("Kiểm tra nhân viên, ngày, giờ và loại công việc.");
      if(!await row("SELECT id FROM employees WHERE id=? AND status='active'",[employeeId]))return fail("Nhân viên không tồn tại hoặc đã ngừng hoạt động.");
      if(classId&&!await row("SELECT id FROM center_classes WHERE id=? AND status='active'",[classId]))return fail("Lớp học không tồn tại hoặc đã tạm ngưng.");
      const key=employeeId+"|"+workDate;
      if(staged.has(key+"|"+startTime+"|"+endTime))return fail("Ngày được chọn bị trùng phân công.");
      if(await row("SELECT id FROM work_assignments WHERE employee_id=? AND work_date=? AND start_time<? AND end_time>? LIMIT 1",[employeeId,workDate,endTime,startTime]))return fail("Nhân viên đã có phân công trùng giờ vào ngày "+workDate+".",409);
      if(parsed.some(a=>a.employeeId===employeeId&&a.workDate===workDate&&a.startTime<endTime&&a.endTime>startTime))return fail("Các ngày được chọn có phân công trùng giờ vào ngày "+workDate+".",409);
      staged.add(key+"|"+startTime+"|"+endTime);parsed.push({employeeId,classId,workDate,startTime,endTime,assignmentType,note});
    }
    const ids:number[]=[];
    await transaction(async connection=>{for(const item of parsed){const[result]=await connection.execute("INSERT INTO work_assignments (employee_id,class_id,work_date,start_time,end_time,assignment_type,note,assigned_by) VALUES (?,?,?,?,?,?,?,?)",[item.employeeId,item.classId,item.workDate,item.startTime,item.endTime,item.assignmentType,item.note,access.user.email]);ids.push(Number((result as {insertId:number}).insertId));}});
    return json({ids},201);
  }
  const id=num(body.id), employeeId=num(body.employeeId), classId=num(body.classId)||null, workDate=text(body.workDate), startTime=text(body.startTime), endTime=text(body.endTime), assignmentType=text(body.assignmentType), note=text(body.note);
  if(method==="PATCH"&&body.action==="delete") {if(!Number.isSafeInteger(id)||id<1)return fail("Thiếu lịch làm việc.");await execute("DELETE FROM work_assignments WHERE id=?",[id]);return json({ok:true});}
  if(!Number.isSafeInteger(employeeId)||employeeId<1||!validDate(workDate)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(startTime)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)||startTime>=endTime||!allowedTypes.has(assignmentType))return fail("Kiểm tra nhân viên, ngày, giờ và loại công việc.");
  if(!await row("SELECT id FROM employees WHERE id=? AND status='active'",[employeeId]))return fail("Nhân viên không tồn tại hoặc đã ngừng hoạt động.");
  if(classId&&!await row("SELECT id FROM center_classes WHERE id=? AND status='active'",[classId]))return fail("Lớp học không tồn tại hoặc đã tạm ngưng.");
  const overlap=await row("SELECT id FROM work_assignments WHERE employee_id=? AND work_date=? AND start_time<? AND end_time>? AND id<>? LIMIT 1",[employeeId,workDate,endTime,startTime,id||0]);
  if(overlap)return fail("Nhân viên đã có phân công trùng giờ trong ngày.",409);
  if(method==="POST") {const result=await execute("INSERT INTO work_assignments (employee_id,class_id,work_date,start_time,end_time,assignment_type,note,assigned_by) VALUES (?,?,?,?,?,?,?,?)",[employeeId,classId,workDate,startTime,endTime,assignmentType,note,access.user.email]);return json({id:result.insertId},201);}
  if(method==="PATCH"&&Number.isSafeInteger(id)&&id>0) {await execute("UPDATE work_assignments SET employee_id=?,class_id=?,work_date=?,start_time=?,end_time=?,assignment_type=?,note=? WHERE id=?",[employeeId,classId,workDate,startTime,endTime,assignmentType,note,id]);return json({ok:true});}
  return fail("Phương thức không được hỗ trợ.",405);
}

async function handle(request: Request) {
  const url = new URL(request.url);
  const resource = url.pathname.replace(/^\/api\/?/, "");
  const method = request.method.toUpperCase();
  const access = await accessFor(request);
  if (isAccessResponse(access)) return access;
  const body = method === "GET" ? {} : await bodyOf(request);
  const permission = requiredPermission(resource,method,body);
  if(permission&&!hasPermission(access,permission))return fail("Vai trò của bạn chưa được cấp quyền cho chức năng này.",403);

  try {
    if (resource === "permissions") return await permissionsApi(access,method,body);
    if (resource === "dashboard" && method === "GET") return await dashboard(access);
    if (resource === "students") return await studentsApi(access,method,body);
    if (resource === "employees") return await employeesApi(access,method,body);
    if (resource === "courses") return await coursesApi(access,method,body);
    if (resource === "classes") return await classesApi(access,method,body);
    if (resource === "attendance") return await attendanceApi(access,method,body,url);
    if (resource === "attendance/report" && method === "GET") return await attendanceReport(access,url);
    if (resource === "users") return await usersApi(access,method,body);
    if (resource === "tuition") return await tuitionApi(access,method,body);
    if (resource === "admissions") return await admissionsApi(access,method,body);
    if (resource === "class-program") return await classProgramApi(access,method,body,url);
    if (resource === "class-roll") return await classRollApi(access,method,body,url);
    if (resource === "books") return await booksApi(access,method,body,url);
    if (resource === "supplies") return await suppliesApi(access,method,body,url);
    if (resource === "reports/revenue" && method === "GET") return await revenueReport(access,url);
    if (resource === "reports/admissions" && method === "GET") return await admissionReport(access,url);
    if (resource === "entrance-exams") return await entranceExamsApi(access,method,body,url);
    if (resource === "entrance-tests") return await entranceTestsApi(access,method,body,url);
    if (resource === "work-assignments") return await workAssignmentsApi(access,method,body,url);
    return fail("Không tìm thấy API hoặc phương thức không được hỗ trợ.", 404);
  } catch (error) {
    console.error("Center API error", error);
    return fail("Không thể xử lý yêu cầu. Vui lòng kiểm tra dữ liệu và thử lại.", 500);
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
