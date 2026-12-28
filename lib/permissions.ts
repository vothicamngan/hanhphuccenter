type BuiltinRole = "admin" | "manager" | "cashier" | "teacher";

export const permissionGroups = [
  { title: "Tổng quan", items: [{ key: "dashboard.view", label: "Xem tổng quan" }] },
  { title: "Học viên", items: [{ key: "students.view", label: "Xem học viên" }, { key: "students.manage", label: "Thêm, sửa và xóa học viên" }] },
  { title: "Nhân sự", items: [{ key: "employees.view", label: "Xem nhân sự" }, { key: "employees.manage", label: "Thêm và sửa nhân sự" }] },
  { title: "Lớp và khóa học", items: [{ key: "classes.view", label: "Xem lớp học" }, { key: "classes.manage", label: "Quản lý lớp học" }, { key: "courses.view", label: "Xem khóa học" }, { key: "courses.manage", label: "Quản lý khóa học" }, { key: "program.view", label: "Xem khung chương trình" }, { key: "program.manage", label: "Ghi nội dung và đánh giá buổi học" }] },
  { title: "Vận hành", items: [{ key: "attendance.view", label: "Xem chấm công" }, { key: "attendance.manage", label: "Ghi chấm công" }, { key: "attendance.report", label: "Xem báo cáo chấm công" }, { key: "work_schedule.view", label: "Xem lịch làm việc" }, { key: "work_schedule.manage", label: "Phân công lịch làm việc" }, { key: "work_types.manage", label: "Quản lý danh mục loại công việc" }, { key: "reception.view", label: "Xem tiếp nhận" }, { key: "reception.manage", label: "Quản lý tiếp nhận" }, { key: "waiting_test.view", label: "Xem danh sách chờ test đầu vào" }, { key: "class_placement.view", label: "Xem danh sách chờ xếp lớp" }, { key: "class_placement.manage", label: "Xếp lớp cho học viên" }, { key: "entrance_exam.view", label: "Xem đề test đầu vào" }, { key: "entrance_exam.manage", label: "Quản lý đề test đầu vào" }, { key: "entrance_test.view", label: "Xem bài test học viên" }, { key: "entrance_test.manage", label: "Tổ chức và chấm test đầu vào" }] },
  { title: "Tài chính và sách", items: [{ key: "tuition.view", label: "Xem học phí" }, { key: "tuition.manage", label: "Thu và cập nhật học phí" }, { key: "books.view", label: "Xem kho sách" }, { key: "books.manage", label: "Quản lý danh mục sách" }, { key: "books.sell", label: "Ghi nhận bán sách" }, { key: "revenue.view", label: "Xem doanh thu" }] },
  { title: "Văn phòng phẩm", items: [{ key: "supplies.view", label: "Xem danh mục văn phòng phẩm" }, { key: "supplies.manage", label: "Sửa danh mục văn phòng phẩm" }, { key: "supplies.receive", label: "Nhập văn phòng phẩm" }, { key: "supplies.issue", label: "Xuất văn phòng phẩm" }] },
  { title: "Tài khoản", items: [{ key: "users.manage", label: "Quản lý người dùng và quyền" }] },
] as const;

export type PermissionKey = (typeof permissionGroups)[number]["items"][number]["key"];
export const allPermissions = permissionGroups.flatMap(group => group.items.map(item => item.key)) as PermissionKey[];
export const roleNames: Record<BuiltinRole, string> = { admin: "Admin", manager: "Quản lý", cashier: "Thu ngân", teacher: "Giáo viên" };

export const defaultRolePermissions: Record<BuiltinRole, PermissionKey[]> = {
  admin: [...allPermissions],
  manager: allPermissions.filter(key => key !== "users.manage"),
  cashier: ["dashboard.view", "students.view", "employees.view", "classes.view", "courses.view", "attendance.view", "attendance.manage", "attendance.report", "tuition.view", "tuition.manage", "books.view", "books.sell", "revenue.view", "reception.view", "reception.manage", "entrance_exam.view", "entrance_test.view", "entrance_test.manage"],
  teacher: ["students.view", "classes.view", "courses.view", "attendance.view", "attendance.report", "program.view", "program.manage", "work_schedule.view", "waiting_test.view", "entrance_exam.view", "entrance_test.view", "entrance_test.manage"],
};

export function normalizePermissions(value: unknown, fallback: PermissionKey[] = []): PermissionKey[] {
  if (!Array.isArray(value)) return fallback;
  const selected = new Set(value.filter((item): item is PermissionKey => typeof item === "string" && item !== "users.manage" && allPermissions.includes(item as PermissionKey)));
  const dependencies: Partial<Record<PermissionKey, PermissionKey[]>> = {
    "students.manage": ["students.view"],
    "employees.manage": ["employees.view"],
    "classes.manage": ["classes.view", "employees.view", "courses.view"],
    "courses.manage": ["courses.view"],
    "program.manage": ["program.view", "classes.view", "students.view"],
    "attendance.manage": ["attendance.view"],
    "work_schedule.manage": ["work_schedule.view", "employees.view", "classes.view"],
    "work_types.manage": ["work_schedule.view"],
    "reception.manage": ["reception.view", "students.view", "classes.view", "tuition.view", "waiting_test.view", "entrance_test.view", "entrance_test.manage", "class_placement.view", "class_placement.manage"],
    "class_placement.manage": ["class_placement.view", "classes.view", "students.view"],
    "entrance_exam.manage": ["entrance_exam.view", "courses.view"],
    "entrance_test.manage": ["entrance_test.view", "waiting_test.view"],
    "tuition.manage": ["tuition.view", "students.view", "courses.view", "classes.view"],
    "books.manage": ["books.view"],
    "books.sell": ["books.view", "students.view"],
    "supplies.manage": ["supplies.view"],
    "supplies.receive": ["supplies.view"],
    "supplies.issue": ["supplies.view"],
  };
  for (const key of selected) for (const dependency of dependencies[key] ?? []) selected.add(dependency);
  return allPermissions.filter(key => selected.has(key));
}
