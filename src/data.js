// Shared data for the whole app. Pages read and edit it through useApp() (see App.jsx).
//
// Cohort  = one department inside one level (فرقة + قسم), e.g. Level 3 • CS.
//   students: everyone in that department/level. groups: how many section groups they are split into.
// A LECTURE gathers the whole cohort in one room at one time.
// A SECTION is held once per group, so each room only holds that group's share of the students.

export const DEPTS = ['CS', 'AI', 'SE', 'IS', 'Math']

export const INITIAL_COHORTS = [
  { id: 'c-1cs', level: 1, dept: 'CS', students: 220, groups: 8 },
  { id: 'c-2se', level: 2, dept: 'SE', students: 140, groups: 5 },
  { id: 'c-2math', level: 2, dept: 'Math', students: 195, groups: 6 },
  { id: 'c-3cs', level: 3, dept: 'CS', students: 180, groups: 6 },
  { id: 'c-3is', level: 3, dept: 'IS', students: 110, groups: 4 },
  { id: 'c-4ai', level: 4, dept: 'AI', students: 85, groups: 3 },
]

// lectures / sections = sessions per week. A section is repeated for every group of the cohort.
// staff: first name teaches the lectures, the others (teaching assistants) share the section groups.
export const INITIAL_COURSES = [
  { code: 'CS301', en: 'Database Systems', ar: 'نظم قواعد البيانات', cohortId: 'c-3cs', staff: 'Dr. Ahmed Hassan • Eng. Dina Fathy', lectures: 1, sections: 2 },
  { code: 'AI402', en: 'Neural Networks & Deep Learning', ar: 'الشبكات العصبية والتعلم العميق', cohortId: 'c-4ai', staff: 'Dr. Sara Mohamed • Eng. Mostafa Nour', lectures: 2, sections: 1 },
  { code: 'SE201', en: 'Object-Oriented Software Design', ar: 'تصميم البرمجيات كائنية التوجه', cohortId: 'c-2se', staff: 'Dr. Mahmoud Khaled • Eng. Sarah Amer', lectures: 1, sections: 2 },
  { code: 'NET305', en: 'Distributed Computer Networks', ar: 'شبكات الحاسب والأنظمة الموزعة', cohortId: 'c-3is', staff: 'Dr. Mohamed Ali • Eng. Tariq Adel • Eng. Hana Samy', lectures: 1, sections: 1 },
  { code: 'MATH201', en: 'Discrete Mathematics & Graph Theory', ar: 'الرياضيات المتقطعة', cohortId: 'c-2math', staff: 'Dr. Mona Zaki', lectures: 2, sections: 0 },
]

// use: what the room can host. 'lecture' | 'section' | 'both'
export const INITIAL_ROOMS = [
  { id: 1, en: 'Lecture Hall A', ar: 'مدرج أ', type: 'hall', use: 'lecture', where: 'Building A • Ground', capacity: 250, load: 92, now: 'CS301 Database Systems', tags: ['Dual Projectors', 'Mic Array', 'Wi-Fi'] },
  { id: 2, en: 'Computer Lab 1', ar: 'معمل حاسب 1', type: 'lab', use: 'section', where: 'Building A • 2nd Floor', capacity: 45, load: 88, now: 'AI-202 Deep Learning Lab', tags: ['RTX 4070', '32GB RAM'] },
  { id: 3, en: 'Computer Lab 2', ar: 'معمل حاسب 2', type: 'lab', use: 'section', where: 'Building A • 2nd Floor', capacity: 40, load: 74, now: null, tags: ['Smart Projector', 'Linux / Windows'] },
  { id: 4, en: 'Lecture Hall 204', ar: 'قاعة 204', type: 'hall', use: 'lecture', where: 'Building B • 2nd Floor', capacity: 120, load: 74, now: 'MATH102 Discrete Structures', tags: ['4K Board', 'Wireless Mic'] },
  { id: 5, en: 'Classroom 101', ar: 'قاعة 101', type: 'class', use: 'both', where: 'Building A • 1st Floor', capacity: 60, load: 62, now: null, tags: ['Laser Projector', 'Whiteboards'] },
  { id: 6, en: 'AI & Robotics Lab', ar: 'معمل الروبوتات', type: 'lab', use: 'section', where: 'Building B • Ground', capacity: 35, load: 65, now: 'Graduation Project Track', tags: ['Jetson Orin', 'Motion Capture'] },
]

// Splits a cohort into its groups as evenly as possible: 180 students / 6 groups = 30 each,
// 110 / 4 = 28, 28, 27, 27.
export function groupSizes({ students, groups }) {
  const n = Math.max(1, groups)
  const base = Math.floor(students / n)
  const extra = students % n
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0))
}

const people = (staff) => staff.split('•').map((s) => s.trim()).filter((s) => s && s !== '—')

// Every session a course needs per week:
//  - each lecture: one session for the whole cohort
//  - each section: one session per group, with only that group's students
export function buildSessions(courses, cohorts) {
  const out = []
  for (const c of courses) {
    const cohort = cohorts.find((x) => x.id === c.cohortId)
    if (!cohort) continue
    const [lecturer = '—', ...assistants] = people(c.staff)
    const base = { code: c.code, title: c.en, titleAr: c.ar, cohortId: cohort.id }
    for (let i = 1; i <= c.lectures; i++) {
      out.push({ ...base, id: `${c.code}-L${i}`, kind: 'lecture', group: 0, students: cohort.students, staff: lecturer })
    }
    const sizes = groupSizes(cohort)
    for (let i = 1; i <= c.sections; i++) {
      sizes.forEach((students, g) => {
        const staff = assistants.length ? assistants[g % assistants.length] : lecturer
        out.push({ ...base, id: `${c.code}-S${i}-G${g + 1}`, kind: 'section', group: g + 1, students, staff })
      })
    }
  }
  return out
}
