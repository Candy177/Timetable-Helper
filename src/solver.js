// The automatic scheduler. Plain functions only (no React, no network), so the Timetable page
// and the Scheduler page use exactly the same rules.
//
// Hard rules (a session is never placed against them):
//  - H-01 / H-03 / H-02: the same instructor, the same students or the same room cannot be used twice in one slot
//  - H-04: the room must hold the students and be meant for that kind of session
//  - H-06: the doctor's "unavailable" boxes, the doctor's day off and the doctor's weekly hours
// Soft rules only decide WHICH free slot is picked. Their weights come from the Constraints page.

import { DEFAULT_WEIGHTS } from './data.js'
import { DEFAULT_SCHEDULE } from './scheduleConfig.js'

export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday']
export const SLOT_COUNT = 5
const periodHours = (period) => {
  if (!period) return 1.5
  const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  return (minutes(period.end) - minutes(period.start)) / 60
}

// Two placed sessions collide when they share a day and a slot, and:
//  - the same room, or the same instructor, or
//  - the same cohort, where a lecture holds everyone. Sections of different groups can run together.
const staffKey = (session) => session.staffCode || session.staff

export const clashes = (a, b) => {
  const sameCohort = a.cohortId === b.cohortId && (a.kind === 'lecture' || b.kind === 'lecture' || a.group === b.group)
  const sameStaff = a.staffCode && b.staffCode
    ? a.staffCode === b.staffCode
    : a.staff !== '—' && b.staff !== '—' && normName(a.staff) === normName(b.staff)
  return a.id !== b.id && a.day === b.day && a.slot === b.slot && (a.room === b.room || sameStaff || sameCohort)
}

// A room fits when it holds the students (the whole cohort for a lecture, one group for a section)
// and is meant for that kind of session.
export const roomAllowed = (room, s) => !s.roomIds?.length || s.roomIds.includes(room.id)
export const fits = (room, s) => room.capacity >= s.students && (room.use === 'both' || room.use === s.kind) && roomAllowed(room, s)

const sharesStudents = (a, b) => a.cohortId === b.cohortId && (a.kind === 'lecture' || b.kind === 'lecture' || a.group === b.group)

// A lecture occupies every group in the cohort. A section occupies only its own group.
const groupsOf = (s) => s.kind === 'lecture'
  ? Array.from({ length: Math.max(1, s.cohortGroups || 1) }, (_, i) => `${s.cohortId}:${i + 1}`)
  : [`${s.cohortId}:${s.group}`]

export function groupDayStats(sessions, placements) {
  const days = new Map()
  const cohorts = new Map()
  for (const session of sessions) {
    const placement = placements[session.id]
    if (!cohorts.has(session.cohortId)) cohorts.set(session.cohortId, new Set())
    if (placement) cohorts.get(session.cohortId).add(placement.day)
    for (const group of groupsOf(session)) {
      if (!days.has(group)) days.set(group, new Set())
      if (placement) days.get(group).add(placement.day)
    }
  }
  const total = [...days.values()].reduce((sum, groupDays) => sum + groupDays.size, 0)
  return { total, groups: days.size, average: days.size ? total / days.size : 0, cohortAverage: cohorts.size ? [...cohorts.values()].reduce((sum, values) => sum + values.size, 0) / cohorts.size : 0, byGroup: Object.fromEntries([...days].map(([group, values]) => [group, [...values].sort((a, b) => a - b)])) }
}

// "Prof. Mohamed Ali" and "Dr. Mohamed Ali" are the same person: titles are dropped before comparing names.
export const normName = (name) =>
  String(name ?? '')
    .toLowerCase()
    .replace(/\b(prof|professor|assoc|assist|dr|eng|mr|mrs|ms)\b\.?/g, ' ')
    .replace(/(^|\s)(أ\.د|د|م)\.(?=\s)/g, ' ')
    .replace(/[.\u2014]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const building = (room) => (room?.where ?? '').split('•')[0].trim()

function push(map, key, value) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

// balanced = the saved weights as they are. compact and faculty lean harder on one rule.
function effectiveWeights(weights, strategy) {
  const w = { ...DEFAULT_WEIGHTS, ...weights }
  if (strategy === 'compact') {
    w.w_gap_penalty *= 1.5
    w.w_morning_pack *= 1.5
    w.w_group_days *= 1.5
  }
  if (strategy === 'days') w.w_group_days = Math.max(100, w.w_group_days * 3)
  if (strategy === 'faculty') w.w_prof_pref *= 2
  return w
}

// Lists what is wrong on a board: session id -> ['room' | 'capacity' | 'use' | 'clash', ...]
export function findProblems(placed, roomById) {
  const problems = new Map()
  const flag = (id, key) => problems.set(id, [...new Set([...(problems.get(id) ?? []), key])])
  const bySlot = new Map()
  for (const s of placed) {
    const room = roomById.get(s.room)
    if (!room) flag(s.id, 'room')
    else {
      if (room.capacity < s.students) flag(s.id, 'capacity')
      if (!(room.use === 'both' || room.use === s.kind)) flag(s.id, 'use')
      if (!roomAllowed(room, s)) flag(s.id, 'restricted')
    }
    push(bySlot, `${s.day}-${s.slot}`, s)
  }
  for (const group of bySlot.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        if (clashes(group[i], group[j])) {
          flag(group[i].id, 'clash')
          flag(group[j].id, 'clash')
        }
      }
    }
  }
  return problems
}

// sessions     : from buildSessions(courses, cohorts)
// placements   : the board now, { sessionId: { day, slot, room } }
// doctors      : the Doctors list (id = staff code, en, ar, max, off)
// availability : { staffCode: [6 strings, one per day, one letter P/A/V/U per period] } from GET /api/availability
// strategy     : 'balanced' | 'compact' | 'days' | 'faculty' (faculty never uses a time marked "avoid")
// fresh        : true = ignore the board and place everything again
// Returns the new board plus what happened. It never changes its inputs.
export function solve({ sessions, placements = {}, rooms, doctors = [], availability = {}, weights = DEFAULT_WEIGHTS, strategy = 'balanced', fresh = false, schedule = DEFAULT_SCHEDULE }) {
  const started = performance.now()
  const w = effectiveWeights(weights, strategy)
  const strict = strategy === 'faculty'
  const roomById = new Map(rooms.map((r) => [r.id, r]))

  const staffIndex = new Map()
  for (const d of doctors) {
    if (d.id) staffIndex.set(normName(d.id), d)
    for (const name of [d.en, d.ar]) {
      const key = normName(name)
      if (key) staffIndex.set(key, d)
    }
  }
  const doctorOf = (s) => {
    if (s.staffCode) return doctors.find((d) => d.id === s.staffCode)
    const key = s.staff === '—' ? '' : normName(s.staff)
    return key ? staffIndex.get(key) : undefined
  }
  const isUnavailable = (doc, day, slot) =>
    !doc || doc.off === DAYS[day] || availability[doc.id]?.[day]?.[slot] === 'U'

  const bySlot = new Map() // 'day-slot' -> sessions
  const byCourse = new Map()
  const byCohortDay = new Map() // 'cohort-day' -> sessions
  const byStaffDay = new Map() // 'staff-day' -> sessions
  const staffTotal = new Map() // staff -> sessions per week
  const groupDays = new Set()
  const cohortDays = new Set()
  const next = {}

  const add = (s) => {
    push(bySlot, `${s.day}-${s.slot}`, s)
    push(byCourse, s.code, s)
    push(byCohortDay, `${s.cohortId}-${s.day}`, s)
    cohortDays.add(`${s.cohortId}:${s.day}`)
    for (const group of groupsOf(s)) groupDays.add(`${group}:${s.day}`)
    const key = staffKey(s)
    if (key && key !== '—') {
      push(byStaffDay, `${key}-${s.day}`, s)
      staffTotal.set(key, (staffTotal.get(key) ?? 0) + periodHours(schedule.periods[s.slot]))
    }
  }

  let kept = 0
  if (!fresh) {
    for (const s of sessions) {
      const p = placements[s.id]
      if (!p) continue
      // A saved placement may predate a change to the instructor's availability.
      if (isUnavailable(doctorOf(s), p.day, p.slot)) continue
      add({ ...s, ...p })
      next[s.id] = p
      kept++
    }
  }

  // Lower is better. Every term is 0 or more, so the total can be shown as a "penalty".
  const costOf = (s, day, slot, room, letter) => {
    let c = day * 0.01 + slot * 0.001 // only to break ties, earliest first
    // Prefer sections after the course lectures within the teaching week.
    // This is a soft penalty so otherwise feasible placements remain possible.
    if (s.kind === 'section') {
      const lectures = (byCourse.get(s.code) ?? []).filter((b) => b.kind === 'lecture')
      const position = day * schedule.periods.length + slot
      for (const lecture of lectures) {
        const lecturePosition = lecture.day * schedule.periods.length + lecture.slot
        if (position <= lecturePosition) c += 25
      }
    }
    if (s.kind === 'lecture') {
      const sections = (byCourse.get(s.code) ?? []).filter((b) => b.kind === 'section')
      const position = day * schedule.periods.length + slot
      for (const section of sections) {
        if (position >= section.day * schedule.periods.length + section.slot) c += 25
      }
    }
    c += (w.w_prof_pref / 100) * (letter === 'P' ? 0 : letter === 'V' ? 4 : 1.5)
    c += (w.w_morning_pack / 100) * slot * 0.6
    const newGroupDays = groupsOf(s).filter((group) => !groupDays.has(`${group}:${day}`)).length
    c += (w.w_group_days / 100) * 12 * newGroupDays
    // The days strategy also packs different groups of the same cohort
    // into days already used by that cohort.
    if (strategy === 'days' && !cohortDays.has(`${s.cohortId}:${day}`)) c += 60

    const mates = (byCohortDay.get(`${s.cohortId}-${day}`) ?? []).filter((b) => sharesStudents(s, b))
    if (mates.length) {
      const nearest = Math.min(...mates.map((b) => Math.abs(b.slot - slot)))
      c += (w.w_gap_penalty / 100) * 3 * Math.max(0, nearest - 1) // empty periods between the students' sessions
    }

    const key = staffKey(s)
    const mine = key === '—' ? [] : (byStaffDay.get(`${key}-${day}`) ?? [])
    c += (w.w_load_spread / 100) * 1.5 * mine.length // keep a doctor's sessions spread over the week

    const here = building(room)
    const neighbours = [...mates, ...mine].filter((b) => Math.abs(b.slot - slot) === 1)
    c += (w.w_dist_penalty / 100) * 2 * neighbours.filter((b) => building(roomById.get(b.room)) !== here).length

    c += ((room.capacity - s.students) / room.capacity) * 0.5 // do not waste a big hall on a small group
    return c
  }

  const pending = sessions
    .filter((s) => !next[s.id])
    .sort((a, b) => (a.kind === 'lecture' ? 0 : 1) - (b.kind === 'lecture' ? 0 : 1) || b.students - a.students)

  const unplaced = []
  const unmatched = new Set()
  let penalty = 0
  let placedNow = 0

  for (const s of pending) {
    const doc = doctorOf(s)
    if (!doc && s.staff !== '—') unmatched.add(s.staff)
    if (!doc) {
      unplaced.push({ session: s, reason: 'availability' })
      continue
    }

    const fitting = rooms.filter((r) => fits(r, s)).sort((a, b) => a.capacity - b.capacity)
    if (!fitting.length) {
      unplaced.push({ session: s, reason: 'capacity' })
      continue
    }
    const key = staffKey(s)
    const fail = { availability: 0, clash: 0, room: 0, hours: 0 }
    let best = null
    for (let day = 0; day < DAYS.length; day++) {
      if (!schedule.days.includes(day)) continue
      for (let slot = 0; slot < schedule.periods.length; slot++) {
        const period = schedule.periods[slot]
        if (!period || (period.kind !== 'both' && period.kind !== s.kind)) continue
        if (doc && (staffTotal.get(key) ?? 0) + periodHours(period) > doc.max) {
          fail.hours++
          continue
        }
        const letter = doc ? (availability[doc.id]?.[day]?.[slot] ?? 'A') : 'A'
        if (isUnavailable(doc, day, slot) || (strict && letter === 'V')) {
          fail.availability++
          continue
        }
        const here = bySlot.get(`${day}-${slot}`) ?? []
        if (here.some((b) => clashes({ ...s, day, slot, room: null }, b))) {
          fail.clash++
          continue
        }
        const busy = new Set(here.map((b) => b.room))
        const free = fitting.filter((r) => !busy.has(r.id))
        if (!free.length) {
          fail.room++
          continue
        }
        for (const room of free) {
          const cost = costOf(s, day, slot, room, letter)
          if (!best || cost < best.cost) best = { day, slot, room: room.id, cost }
        }
      }
    }

    if (!best) {
      const reason = Object.entries(fail).sort((a, b) => b[1] - a[1])[0][0]
      unplaced.push({ session: s, reason })
      continue
    }
    const place = { day: best.day, slot: best.slot, room: best.room }
    add({ ...s, ...place })
    next[s.id] = place
    penalty += best.cost
    placedNow++
  }

  const ms = Math.max(1, Math.round(performance.now() - started))
  const log = [
    `Loaded ${sessions.length} sessions, ${rooms.length} rooms, ${doctors.length} doctors.`,
    fresh ? 'Started from an empty board.' : `Kept ${kept} session(s) already on the board.`,
    `Placed ${placedNow} of ${pending.length} session(s) in ${ms} ms (${strategy}).`,
    unmatched.size ? `Availability was not checked for ${unmatched.size} staff name(s) that are not in the Doctors list.` : 'Availability checked for every instructor.',
    `Soft penalty of this run: ${penalty.toFixed(1)}.`,
  ]
  if (unplaced.length) log.push(`${unplaced.length} session(s) could not be placed.`)

  return { placements: next, placedNow, kept, unplaced, unmatched: [...unmatched], penalty: Math.round(penalty * 10) / 10, ms, log }
}
