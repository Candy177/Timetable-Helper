export const NAV = [
  { path: 'dashboard', icon: 'grid_view', en: 'Dashboard', ar: 'لوحة التحكم' },
  { path: 'departments', icon: 'account_tree', en: 'Departments', ar: 'أقسام الكلية' },
  { path: 'cohorts', icon: 'groups', en: 'Cohorts & Sections', ar: 'الفرق والسكاشن' },
  { path: 'courses', icon: 'menu_book', en: 'Courses', ar: 'المقررات' },
  { path: 'doctors', icon: 'group', en: 'Faculty', ar: 'الدكاترة' },
  { path: 'academicTitles', icon: 'school', en: 'Academic titles', ar: 'الدرجات العلمية' },
  { path: 'rooms', icon: 'meeting_room', en: 'Classrooms & Labs', ar: 'القاعات والمعامل' },
  { path: 'availability', icon: 'event_available', en: 'Doctor Availability', ar: 'إتاحة الدكاترة' },
  { path: 'scheduler', icon: 'smart_toy', en: 'Automatic Scheduling', ar: 'الجدولة التلقائية' },
  { path: 'timetable', icon: 'calendar_month', en: 'Timetable', ar: 'الجدول الدراسي' },
  { path: 'constraints', icon: 'tune', en: 'Scheduling Constraints', ar: 'قيود الجدولة' },
  { path: 'requests', icon: 'swap_horiz', en: 'Change Requests', ar: 'طلبات التغيير' },
  { path: 'settings', icon: 'settings', en: 'Schedule settings', ar: 'إعدادات الجدول' },
  { path: 'accounts', icon: 'manage_accounts', en: 'Login accounts', ar: 'حسابات الدخول' },
  { path: 'profile', icon: 'person', en: 'My profile', ar: 'ملفي الشخصي' },
]

export const NAV_GROUPS = [
  { en: 'Overview', ar: 'نظرة عامة', paths: ['dashboard'] },
  { en: 'College data', ar: 'بيانات الكلية', paths: ['departments', 'cohorts', 'courses', 'doctors', 'academicTitles', 'rooms'] },
  { en: 'Scheduling', ar: 'الجدولة', paths: ['scheduler', 'timetable', 'availability', 'constraints', 'requests', 'settings'] },
  { en: 'Administration', ar: 'الإدارة', paths: ['accounts', 'profile'] },
]

export const BOTTOM = [
  { path: 'dashboard', icon: 'grid_view', en: 'Home', ar: 'الرئيسية' },
  { path: 'timetable', icon: 'calendar_today', en: 'Timetable', ar: 'الجدول' },
  { path: 'scheduler', icon: 'auto_awesome', en: 'Smart', ar: 'الذكية' },
  { path: 'availability', icon: 'event_available', en: 'Availability', ar: 'الإتاحة' },
]

export const DOCTOR_NAV = [
  { path: 'dashboard', icon: 'grid_view', en: 'My home', ar: 'الرئيسية' },
  { path: 'timetable', icon: 'calendar_month', en: 'My timetable', ar: 'جدولي' },
  { path: 'availability', icon: 'event_available', en: 'My priorities', ar: 'أولوياتي' },
  { path: 'requests', icon: 'swap_horiz', en: 'Change requests', ar: 'طلبات التغيير' },
  { path: 'profile', icon: 'person', en: 'My profile', ar: 'ملفي الشخصي' },
]

export const DOCTOR_BOTTOM = DOCTOR_NAV.slice(0, 3)
