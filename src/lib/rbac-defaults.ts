import type { PortalType } from "@prisma/client";

export interface PermissionSeedDef {
  module_code: string;
  module_name: string;
  portal_scope: PortalType;
  action: string;
  code: string;
  description: string;
}

const MODULES_BY_PORTAL: Record<
  PortalType,
  Array<{ code: string; name: string; actions: string[] }>
> = {
  SUPERADMIN: [
    { code: "dashboard", name: "Superadmin Dashboard", actions: ["view"] },
    { code: "companies", name: "Companies & Tenants", actions: ["view", "create", "edit", "delete"] },
    { code: "profile", name: "Profile Settings", actions: ["view", "edit"] },
  ],
  ADMIN: [
    { code: "dashboard", name: "Admin Dashboard", actions: ["view"] },
    { code: "courses", name: "Course Management", actions: ["view", "create", "edit", "delete"] },
    { code: "syllabus", name: "Syllabus Management", actions: ["view", "create", "edit", "delete"] },
    { code: "batches", name: "Batch Management", actions: ["view", "create", "edit", "delete"] },
    { code: "timetable_report", name: "Timetable Report", actions: ["view", "edit"] },
    { code: "coach_payment", name: "Coach Payment", actions: ["view", "create", "edit"] },
    { code: "coach_payment_history", name: "Coach Payment History", actions: ["view"] },
    { code: "schedules", name: "Schedule Management", actions: ["view", "create", "edit", "delete"] },
    { code: "students", name: "Student Management", actions: ["view", "create", "edit", "delete"] },
    { code: "registrations", name: "Registration Requests", actions: ["view", "approve", "delete"] },
    { code: "student_leaves", name: "Student Leave Management", actions: ["view", "approve"] },
    { code: "fee_entry", name: "Fee Entry & Refunds", actions: ["view", "create", "edit"] },
    { code: "fee_collection", name: "Fee Collection Report", actions: ["view"] },
    { code: "fee_status", name: "Fee Status Reports", actions: ["view"] },
    { code: "daily_statement", name: "Daily Statement", actions: ["view", "create", "edit", "delete"] },
    { code: "daily_attendance", name: "Daily Attendance", actions: ["view", "create", "edit"] },
    { code: "attendance_report", name: "Attendance Report", actions: ["view"] },
    { code: "coaches", name: "Coach Management", actions: ["view", "create", "edit", "delete"] },
    { code: "parents", name: "Parent Management", actions: ["view", "create", "edit", "delete"] },
    { code: "venues", name: "Venue Management", actions: ["view", "create", "edit", "delete"] },
    { code: "visionloop", name: "VisionLoop Meetings", actions: ["view", "create", "edit", "delete"] },
    { code: "chat", name: "Chat", actions: ["view", "create"] },
    { code: "notifications", name: "Notifications", actions: ["view", "create", "delete"] },
    { code: "roles", name: "Roles & RBAC", actions: ["view", "create", "edit", "delete"] },
    { code: "profile", name: "Profile Settings", actions: ["view", "edit"] },
  ],
  COACH: [
    { code: "dashboard", name: "Coach Dashboard", actions: ["view"] },
    { code: "batches", name: "My Batches", actions: ["view"] },
    { code: "schedules", name: "My Classes & Timetable", actions: ["view", "edit"] },
    { code: "daily_attendance", name: "Mark Attendance", actions: ["view", "create", "edit"] },
    { code: "student_leaves", name: "Student Leaves", actions: ["view", "approve"] },
    { code: "coach_payment_history", name: "My Payment History", actions: ["view"] },
    { code: "visionloop", name: "VisionLoop Meetings", actions: ["view", "create"] },
    { code: "chat", name: "Chat", actions: ["view", "create"] },
    { code: "notifications", name: "Notifications", actions: ["view"] },
    { code: "profile", name: "Profile Settings", actions: ["view", "edit"] },
  ],
  STUDENT: [
    { code: "dashboard", name: "Student Dashboard", actions: ["view"] },
    { code: "courses", name: "Courses & Registration", actions: ["view", "create"] },
    { code: "schedules", name: "My Classes", actions: ["view"] },
    { code: "daily_attendance", name: "My Attendance", actions: ["view"] },
    { code: "student_leaves", name: "My Leaves", actions: ["view", "create"] },
    { code: "fee_entry", name: "My Fees & Payments", actions: ["view"] },
    { code: "visionloop", name: "VisionLoop Meetings", actions: ["view"] },
    { code: "chat", name: "Chat", actions: ["view", "create"] },
    { code: "notifications", name: "Notifications", actions: ["view"] },
    { code: "profile", name: "Profile Settings", actions: ["view", "edit"] },
  ],
  PARENT: [
    { code: "dashboard", name: "Parent Dashboard", actions: ["view"] },
    { code: "children", name: "My Children", actions: ["view"] },
    { code: "schedules", name: "Children Classes", actions: ["view"] },
    { code: "daily_attendance", name: "Children Attendance", actions: ["view"] },
    { code: "fee_entry", name: "Children Fees", actions: ["view"] },
    { code: "visionloop", name: "VisionLoop Meetings", actions: ["view"] },
    { code: "chat", name: "Chat", actions: ["view", "create"] },
    { code: "notifications", name: "Notifications", actions: ["view"] },
    { code: "profile", name: "Profile Settings", actions: ["view", "edit"] },
  ],
};

export function getAllPermissionDefinitions(): PermissionSeedDef[] {
  const list: PermissionSeedDef[] = [];
  for (const [portal, modules] of Object.entries(MODULES_BY_PORTAL) as Array<
    [PortalType, Array<{ code: string; name: string; actions: string[] }>]
  >) {
    const scope = portal.toLowerCase();
    for (const mod of modules) {
      for (const action of mod.actions) {
        list.push({
          module_code: mod.code,
          module_name: mod.name,
          portal_scope: portal,
          action,
          code: `${scope}.${mod.code}.${action}`,
          description: `Allow ${action} access on ${mod.name} (${portal})`,
        });
      }
    }
  }
  return list;
}

export interface SidebarSeedNode {
  title: string;
  route_path?: string;
  icon: string;
  permission_code?: string;
  sort_order: number;
  children?: Omit<SidebarSeedNode, "children">[];
}

export const DEFAULT_SIDEBAR_CONFIG: Record<PortalType, SidebarSeedNode[]> = {
  SUPERADMIN: [
    {
      title: "Dashboard",
      route_path: "/superadmin/dashboard",
      icon: "LayoutDashboard",
      permission_code: "superadmin.dashboard.view",
      sort_order: 1,
    },
    {
      title: "Companies & Tenants",
      route_path: "/superadmin/companies",
      icon: "Building2",
      permission_code: "superadmin.companies.view",
      sort_order: 2,
    },
    {
      title: "Profile",
      route_path: "/superadmin/profile",
      icon: "UserCog",
      permission_code: "superadmin.profile.view",
      sort_order: 3,
    },
  ],
  ADMIN: [
    {
      title: "Dashboard",
      route_path: "/admin/dashboard",
      icon: "LayoutDashboard",
      permission_code: "admin.dashboard.view",
      sort_order: 1,
    },
    {
      title: "Course Management",
      icon: "BookOpen",
      permission_code: "admin.courses.view",
      sort_order: 2,
      children: [
        {
          title: "Course List",
          route_path: "/admin/courses",
          icon: "List",
          permission_code: "admin.courses.view",
          sort_order: 1,
        },
        {
          title: "Syllabus",
          route_path: "/admin/syllabus",
          icon: "FileText",
          permission_code: "admin.syllabus.view",
          sort_order: 2,
        },
      ],
    },
    {
      title: "Batch Management",
      icon: "Layers",
      permission_code: "admin.batches.view",
      sort_order: 3,
      children: [
        {
          title: "Batch List",
          route_path: "/admin/batches",
          icon: "Layers",
          permission_code: "admin.batches.view",
          sort_order: 1,
        },
        {
          title: "Timetable Report",
          route_path: "/admin/batches/timetable-report",
          icon: "CalendarClock",
          permission_code: "admin.timetable_report.view",
          sort_order: 2,
        },
        {
          title: "Coach Payment",
          route_path: "/admin/batches/coach-payments",
          icon: "Wallet",
          permission_code: "admin.coach_payment.view",
          sort_order: 3,
        },
        {
          title: "Payment History",
          route_path: "/admin/batches/payment-history",
          icon: "Receipt",
          permission_code: "admin.coach_payment_history.view",
          sort_order: 4,
        },
      ],
    },
    {
      title: "Schedule Management",
      route_path: "/admin/schedules",
      icon: "CalendarDays",
      permission_code: "admin.schedules.view",
      sort_order: 4,
    },
    {
      title: "Student Management",
      icon: "GraduationCap",
      permission_code: "admin.students.view",
      sort_order: 5,
      children: [
        {
          title: "Student List",
          route_path: "/admin/students",
          icon: "Users",
          permission_code: "admin.students.view",
          sort_order: 1,
        },
        {
          title: "Registration Requests",
          route_path: "/admin/students/registrations",
          icon: "ClipboardCheck",
          permission_code: "admin.registrations.view",
          sort_order: 2,
        },
        {
          title: "Student Leave",
          route_path: "/admin/students/leaves",
          icon: "CalendarOff",
          permission_code: "admin.student_leaves.view",
          sort_order: 3,
        },
      ],
    },
    {
      title: "Fee Management",
      icon: "CreditCard",
      permission_code: "admin.fee_entry.view",
      sort_order: 6,
      children: [
        {
          title: "Fee Entry List",
          route_path: "/admin/fees",
          icon: "Banknote",
          permission_code: "admin.fee_entry.view",
          sort_order: 1,
        },
        {
          title: "Fee Collection Report",
          route_path: "/admin/fees/collection-report",
          icon: "TrendingUp",
          permission_code: "admin.fee_collection.view",
          sort_order: 2,
        },
        {
          title: "Fee Status Reports",
          route_path: "/admin/fees/status-report",
          icon: "FileBarChart2",
          permission_code: "admin.fee_status.view",
          sort_order: 3,
        },
        {
          title: "Daily Statement",
          route_path: "/admin/fees/daily-statement",
          icon: "BookSpreadsheet",
          permission_code: "admin.daily_statement.view",
          sort_order: 4,
        },
      ],
    },
    {
      title: "Attendance Management",
      icon: "CheckSquare",
      permission_code: "admin.daily_attendance.view",
      sort_order: 7,
      children: [
        {
          title: "Daily Attendance",
          route_path: "/admin/attendance",
          icon: "UserCheck",
          permission_code: "admin.daily_attendance.view",
          sort_order: 1,
        },
        {
          title: "Attendance Report",
          route_path: "/admin/attendance/report",
          icon: "BarChart3",
          permission_code: "admin.attendance_report.view",
          sort_order: 2,
        },
        {
          title: "Student Leave",
          route_path: "/admin/attendance/leaves",
          icon: "CalendarOff",
          permission_code: "admin.student_leaves.view",
          sort_order: 3,
        },
      ],
    },
    {
      title: "Coaches",
      route_path: "/admin/coaches",
      icon: "Award",
      permission_code: "admin.coaches.view",
      sort_order: 8,
    },
    {
      title: "Parents",
      route_path: "/admin/parents",
      icon: "HeartHandshake",
      permission_code: "admin.parents.view",
      sort_order: 9,
    },
    {
      title: "Venues",
      route_path: "/admin/venues",
      icon: "MapPin",
      permission_code: "admin.venues.view",
      sort_order: 10,
    },
    {
      title: "VisionLoop",
      icon: "Video",
      permission_code: "admin.visionloop.view",
      sort_order: 11,
      children: [
        {
          title: "Meetings",
          route_path: "/admin/visionloop",
          icon: "Video",
          permission_code: "admin.visionloop.view",
          sort_order: 1,
        },
        {
          title: "Meeting History",
          route_path: "/admin/visionloop/history",
          icon: "History",
          permission_code: "admin.visionloop.view",
          sort_order: 2,
        },
      ],
    },
    {
      title: "Chat",
      route_path: "/admin/chat",
      icon: "MessageSquare",
      permission_code: "admin.chat.view",
      sort_order: 12,
    },
    {
      title: "Notifications",
      route_path: "/admin/notifications",
      icon: "Bell",
      permission_code: "admin.notifications.view",
      sort_order: 13,
    },
    {
      title: "Roles & Permissions",
      icon: "ShieldCheck",
      permission_code: "admin.roles.view",
      sort_order: 14,
      children: [
        {
          title: "Roles & Permissions",
          route_path: "/admin/roles",
          icon: "ShieldCheck",
          permission_code: "admin.roles.view",
          sort_order: 1,
        },
        {
          title: "Create Users",
          route_path: "/admin/roles/users",
          icon: "Users",
          permission_code: "admin.roles.view",
          sort_order: 2,
        },
      ],
    },
    {
      title: "Profile",
      route_path: "/admin/profile",
      icon: "UserCog",
      permission_code: "admin.profile.view",
      sort_order: 15,
    },
  ],
  COACH: [
    {
      title: "Dashboard",
      route_path: "/coach/dashboard",
      icon: "LayoutDashboard",
      permission_code: "coach.dashboard.view",
      sort_order: 1,
    },
    {
      title: "My Batches",
      route_path: "/coach/batches",
      icon: "Layers",
      permission_code: "coach.batches.view",
      sort_order: 2,
    },
    {
      title: "My Classes",
      route_path: "/coach/classes",
      icon: "CalendarDays",
      permission_code: "coach.schedules.view",
      sort_order: 3,
    },
    {
      title: "Mark Attendance",
      route_path: "/coach/attendance",
      icon: "UserCheck",
      permission_code: "coach.daily_attendance.view",
      sort_order: 4,
    },
    {
      title: "Student Leaves",
      route_path: "/coach/leaves",
      icon: "CalendarOff",
      permission_code: "coach.student_leaves.view",
      sort_order: 5,
    },
    {
      title: "My Payments",
      route_path: "/coach/payments",
      icon: "Wallet",
      permission_code: "coach.coach_payment_history.view",
      sort_order: 6,
    },
    {
      title: "VisionLoop",
      icon: "Video",
      permission_code: "coach.visionloop.view",
      sort_order: 7,
      children: [
        {
          title: "Meetings",
          route_path: "/coach/visionloop",
          icon: "Video",
          permission_code: "coach.visionloop.view",
          sort_order: 1,
        },
        {
          title: "Meeting History",
          route_path: "/coach/visionloop/history",
          icon: "History",
          permission_code: "coach.visionloop.view",
          sort_order: 2,
        },
      ],
    },
    {
      title: "Chat",
      route_path: "/coach/chat",
      icon: "MessageSquare",
      permission_code: "coach.chat.view",
      sort_order: 8,
    },
    {
      title: "Notifications",
      route_path: "/coach/notifications",
      icon: "Bell",
      permission_code: "coach.notifications.view",
      sort_order: 9,
    },
    {
      title: "Profile",
      route_path: "/coach/profile",
      icon: "UserCog",
      permission_code: "coach.profile.view",
      sort_order: 10,
    },
  ],
  STUDENT: [
    {
      title: "Dashboard",
      route_path: "/student/dashboard",
      icon: "LayoutDashboard",
      permission_code: "student.dashboard.view",
      sort_order: 1,
    },
    {
      title: "Courses & Enroll",
      route_path: "/student/courses",
      icon: "BookOpen",
      permission_code: "student.courses.view",
      sort_order: 2,
    },
    {
      title: "My Classes",
      route_path: "/student/classes",
      icon: "CalendarDays",
      permission_code: "student.schedules.view",
      sort_order: 3,
    },
    {
      title: "My Attendance",
      route_path: "/student/attendance",
      icon: "UserCheck",
      permission_code: "student.daily_attendance.view",
      sort_order: 4,
    },
    {
      title: "My Leaves",
      route_path: "/student/leaves",
      icon: "CalendarOff",
      permission_code: "student.student_leaves.view",
      sort_order: 5,
    },
    {
      title: "My Fees",
      route_path: "/student/fees",
      icon: "CreditCard",
      permission_code: "student.fee_entry.view",
      sort_order: 6,
    },
    {
      title: "VisionLoop",
      icon: "Video",
      permission_code: "student.visionloop.view",
      sort_order: 7,
      children: [
        {
          title: "Meetings",
          route_path: "/student/visionloop",
          icon: "Video",
          permission_code: "student.visionloop.view",
          sort_order: 1,
        },
        {
          title: "Meeting History",
          route_path: "/student/visionloop/history",
          icon: "History",
          permission_code: "student.visionloop.view",
          sort_order: 2,
        },
      ],
    },
    {
      title: "Chat",
      route_path: "/student/chat",
      icon: "MessageSquare",
      permission_code: "student.chat.view",
      sort_order: 8,
    },
    {
      title: "Notifications",
      route_path: "/student/notifications",
      icon: "Bell",
      permission_code: "student.notifications.view",
      sort_order: 9,
    },
    {
      title: "Profile",
      route_path: "/student/profile",
      icon: "UserCog",
      permission_code: "student.profile.view",
      sort_order: 10,
    },
  ],
  PARENT: [
    {
      title: "Dashboard",
      route_path: "/parent/dashboard",
      icon: "LayoutDashboard",
      permission_code: "parent.dashboard.view",
      sort_order: 1,
    },
    {
      title: "My Children",
      route_path: "/parent/children",
      icon: "Users",
      permission_code: "parent.children.view",
      sort_order: 2,
    },
    {
      title: "Children Classes",
      route_path: "/parent/classes",
      icon: "CalendarDays",
      permission_code: "parent.schedules.view",
      sort_order: 3,
    },
    {
      title: "Children Attendance",
      route_path: "/parent/attendance",
      icon: "UserCheck",
      permission_code: "parent.daily_attendance.view",
      sort_order: 4,
    },
    {
      title: "Children Fees",
      route_path: "/parent/fees",
      icon: "CreditCard",
      permission_code: "parent.fee_entry.view",
      sort_order: 5,
    },
    {
      title: "VisionLoop",
      icon: "Video",
      permission_code: "parent.visionloop.view",
      sort_order: 6,
      children: [
        {
          title: "Meetings",
          route_path: "/parent/visionloop",
          icon: "Video",
          permission_code: "parent.visionloop.view",
          sort_order: 1,
        },
        {
          title: "Meeting History",
          route_path: "/parent/visionloop/history",
          icon: "History",
          permission_code: "parent.visionloop.view",
          sort_order: 2,
        },
      ],
    },
    {
      title: "Chat",
      route_path: "/parent/chat",
      icon: "MessageSquare",
      permission_code: "parent.chat.view",
      sort_order: 7,
    },
    {
      title: "Notifications",
      route_path: "/parent/notifications",
      icon: "Bell",
      permission_code: "parent.notifications.view",
      sort_order: 8,
    },
    {
      title: "Profile",
      route_path: "/parent/profile",
      icon: "UserCog",
      permission_code: "parent.profile.view",
      sort_order: 9,
    },
  ],
};
