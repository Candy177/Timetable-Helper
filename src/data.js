// Shared helpers for the whole app. The data itself (doctors, cohorts, courses, rooms, placements)
// comes from SQL Server through the API (see App.jsx and server/routes.js).
//
// Cohort  = one department inside one level (فرقة + قسم), e.g. Level 3 • CS.
//   students: everyone in that department/level. groups: how many section groups they are split into.
// A LECTURE gathers the whole cohort in one room at one time.
// A SECTION is held once per group, so each room only holds that group's share of the students.

export const DEPTS = ['CS', 'AI', 'SE', 'IS', 'Math']

// The soft rules of the scheduler: [key, English, Arabic, default weight 0-100].
// The Constraints page edits the weights, the API saves them, and src/solver.js uses them.
export const SOFT_RULES = [
  ['w_prof_pref', 'Faculty preferred time slots', 'تفضيلات أوقات الدكاترة', 85],
  ['w_gap_penalty', 'Minimize student gaps', 'تقليل فراغات الطلاب', 95],
  ['w_group_days', 'Fewer teaching days per group', 'تقليل أيام حضور كل مجموعة', 65],
  ['w_dist_penalty', 'Campus proximity & transit', 'تقليل التنقل بين المباني', 70],
  ['w_load_spread', 'Balanced daily faculty load', 'توازن العبء اليومي', 80],
  ['w_morning_pack', 'Early schedule packing', 'تركيز المحاضرات صباحاً', 60],
]
export const DEFAULT_WEIGHTS = Object.fromEntries(SOFT_RULES.map(([key, , , weight]) => [key, weight]))

// Splits a cohort into its groups as evenly as possible: 180 students / 6 groups = 30 each,
// 110 / 4 = 28, 28, 27, 27.
export function groupSizes({ students, groups }) {
  const n = Math.max(1, groups)
  const base = Math.floor(students / n)
  const extra = students % n
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0))
}

const people = (staff) => staff.split('•').map((s) => s.trim()).filter((s) => s && s !== '—')

// lectures / sections = sessions per week. A section is repeated for every group of the cohort.
// staff: first name teaches the lectures, the others (teaching assistants) share the section groups.
//
// Every session a course needs per week:
//  - each lecture: one session for the whole cohort
//  - each section: one session per group, with only that group's students
export function buildSessions(courses, cohorts) {
  const out = []
  for (const c of courses) {
    const cohort = cohorts.find((x) => x.id === c.cohortId)
    if (!cohort) continue
    const [lecturer = '—', ...assistants] = people(c.staff)
    const base = { code: c.code, title: c.en, titleAr: c.ar, cohortId: cohort.id, cohortGroups: cohort.groups }
    const assigned = c.assignmentMode || Object.keys(c.assignments ?? {}).length > 0
    const staffFor = (id, legacy) => {
      const person = c.assignments?.[id]
      if (person) return { staff: person.en, staffAr: person.ar, staffCode: person.code }
      return assigned ? { staff: '—', staffAr: '—', staffCode: null } : { staff: legacy, staffAr: legacy, staffCode: null }
    }
    const roomsFor = (id) => ({ roomIds: c.roomAssignments?.[id] ?? [] })
    for (let i = 1; i <= c.lectures; i++) {
      const id = `${c.code}-L${i}`
      out.push({ ...base, ...staffFor(id, lecturer), ...roomsFor(id), id, kind: 'lecture', group: 0, students: cohort.students })
    }
    const sizes = groupSizes(cohort)
    for (let i = 1; i <= c.sections; i++) {
      sizes.forEach((students, g) => {
        const id = `${c.code}-S${i}-G${g + 1}`
        const legacy = assistants.length ? assistants[g % assistants.length] : lecturer
        out.push({ ...base, ...staffFor(id, legacy), ...roomsFor(id), id, kind: 'section', group: g + 1, students })
      })
    }
  }
  return out
}
