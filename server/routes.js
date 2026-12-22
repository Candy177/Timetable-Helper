// All the API routes. The browser talks to these; they talk to SQL Server.
// Every route returns the same shapes the React pages already use (see src/data.js), so the pages stay simple.
import { Router } from 'express'
import { getPool, sql, withTransaction } from './db.js'
import { buildSessions, DEFAULT_WEIGHTS } from '../src/data.js'
import { findProblems, fits } from '../src/solver.js'
import { DEFAULT_SCHEDULE } from '../src/scheduleConfig.js'
import { HttpError, int, oneOf, str } from './validate.js'
import { clearSessionCookie, hashPassword, makeSession, newPasswordOf, requireAdmin, requireAuth, requireDoctor, setSessionCookie, verifyPassword } from './auth.js'

const DASH = '\u2014' // "no value" mark used by the pages and by the database defaults
const MAX_ID = 2147483647

async function readScheduleSettings(db) {
  const r = await run(db, 'SELECT config FROM schedule_settings WHERE id = 1')
  return r.recordset[0] ? JSON.parse(r.recordset[0].config) : DEFAULT_SCHEDULE
}

// Runs one query. params = { name: [sqlType, value] }. db is the pool or a transaction.
function run(db, text, params = {}) {
  const request = db.request()
  for (const [name, [type, value]] of Object.entries(params)) request.input(name, type, value)
  return request.query(text)
}

// Lets only one request at a time work on the same thing (for example the whole timetable).
async function lock(tx, resource) {
  const r = await run(
    tx,
    `DECLARE @status int;
     EXEC @status = sp_getapplock @Resource = @res, @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
     SELECT @status AS status;`,
    { res: [sql.NVarChar(200), resource] },
  )
  if (r.recordset[0].status < 0) throw new HttpError(503, 'The database is busy saving, try again')
}

async function currentSemesterId(db) {
  const r = await run(db, 'SELECT TOP 1 id FROM semesters ORDER BY id DESC')
  return r.recordset[0]?.id ?? null
}

// The database needs at least one semester for availability. 001_availability_mssql.sql adds one, this is a safety net.
export async function ensureSemester() {
  const pool = await getPool()
  await run(pool, `IF NOT EXISTS (SELECT 1 FROM semesters) INSERT INTO semesters (name) VALUES (N'Fall 2025')`)
}

const toSemester = (r) => ({ id: r.id, name: r.name, publishedAt: r.published_at ? new Date(r.published_at).toISOString() : null })

// The saved weights of the soft rules. A rule that was never saved keeps its default.
async function readWeights(db, semesterId) {
  const r = await run(db, 'SELECT rule_key, weight FROM constraint_weights WHERE semester_id = @semester', { semester: [sql.Int, semesterId] })
  const weights = { ...DEFAULT_WEIGHTS }
  for (const row of r.recordset) if (row.rule_key in weights) weights[row.rule_key] = row.weight
  return weights
}

// ---------------------------------------------------------------- doctors

const toDoctor = (r) => ({
  id: r.staff_code,
  en: r.name_en,
  ar: r.name_ar,
  title: r.title,
  dept: r.department,
  email: r.email,
  courses: r.courses,
  load: Number(r.load_hours),
  max: r.max_hours,
  off: r.day_off,
  filed: r.filed === 1, // has this doctor saved availability for the current semester
})

async function listDoctors(db, code = null) {
  const semester = await currentSemesterId(db)
  const r = await run(
    db,
    `SELECT d.staff_code, d.name_en, d.name_ar, d.email, d.department, d.max_hours, d.title, d.courses, d.day_off, d.load_hours,
            CASE WHEN EXISTS (SELECT 1 FROM availability a WHERE a.doctor_id = d.id AND a.semester_id = @semester) THEN 1 ELSE 0 END AS filed
     FROM doctors d
     WHERE (@code IS NULL OR d.staff_code = @code)
     ORDER BY d.id`,
    { semester: [sql.Int, semester], code: [sql.NVarChar(50), code] },
  )
  return r.recordset.map(toDoctor)
}

function doctorFields(b = {}) {
  const en = str(b.en, 'English name')
  const email = str(b.email, 'Email', { max: 254 })
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Email is not valid')
  return {
    en,
    ar: str(b.ar, 'Arabic name'),
    email,
    title: str(b.title, 'Title', { max: 50 }),
    dept: str(b.dept, 'Department', { max: 100 }),
    courses: str(b.courses, 'Courses', { max: 500, required: false, fallback: DASH }),
    max: int(b.max, 'Max weekly hours', 1, 40),
    off: str(b.off, 'Day off', { max: 20, required: false, fallback: DASH }),
  }
}

const doctorParams = (f) => ({
  en: [sql.NVarChar(200), f.en],
  ar: [sql.NVarChar(200), f.ar],
  email: [sql.NVarChar(254), f.email],
  dept: [sql.NVarChar(100), f.dept],
  max: [sql.Int, f.max],
  title: [sql.NVarChar(50), f.title],
  courses: [sql.NVarChar(500), f.courses],
  off: [sql.NVarChar(20), f.off],
})

// ---------------------------------------------------------------- cohorts

const toCohort = (r) => ({ id: r.id, level: r.year_level, dept: r.dept, students: r.students, groups: r.group_count })

async function getCohort(db, id) {
  const r = await run(db, 'SELECT id, year_level, dept, students, group_count FROM cohorts WHERE id = @id', { id: [sql.Int, id] })
  return r.recordset[0] ? toCohort(r.recordset[0]) : null
}

function cohortFields(b = {}) {
  const f = {
    level: int(b.level, 'Level', 1, 7),
    dept: str(b.dept, 'Department', { max: 100 }),
    students: int(b.students, 'Students', 1, 100000),
    groups: int(b.groups, 'Section groups', 1, 30),
  }
  if (f.groups > f.students) throw new HttpError(400, 'Groups cannot be more than students')
  return f
}

const cohortParams = (f) => ({
  level: [sql.SmallInt, f.level],
  dept: [sql.NVarChar(100), f.dept],
  students: [sql.Int, f.students],
  groups: [sql.SmallInt, f.groups],
})

// ---------------------------------------------------------------- courses

const toCourse = (r, assignmentRows = [], roomRows = []) => {
  const assignments = Object.fromEntries(assignmentRows.map((assignment) => [assignment.session_id, {
    code: assignment.staff_code,
    en: assignment.name_en,
    ar: assignment.name_ar,
    role: assignment.session_kind,
  }]))
  return {
    code: r.code,
    en: r.name_en,
    ar: r.name_ar,
    cohortId: r.cohort_id,
    staff: r.staff,
    lectures: r.lectures,
    sections: r.sections,
    assignments,
    roomAssignments: roomRows.reduce((result, row) => {
      ;(result[row.session_id] ??= []).push(row.room_id)
      return result
    }, {}),
    assignmentMode: assignmentRows.length > 0 || r.staff === DASH,
  }
}

async function readCourseAssignments(db, code = null) {
  const result = await run(db,
    `SELECT a.course_code, a.session_id, a.session_kind, d.staff_code, d.name_en, d.name_ar
     FROM course_session_staff a JOIN doctors d ON d.id = a.doctor_id
     WHERE @code IS NULL OR a.course_code = @code`,
    { code: [sql.NVarChar(50), code] },
  )
  return result.recordset
}

async function readCourseRooms(db, code = null) {
  const result = await run(db,
    'SELECT course_code, session_id, room_id FROM course_session_rooms WHERE @code IS NULL OR course_code = @code ORDER BY room_id',
    { code: [sql.NVarChar(50), code] },
  )
  return result.recordset
}

async function listCourses(db) {
  const courses = await run(db, 'SELECT code, name_en, name_ar, cohort_id, staff, lectures, sections FROM courses ORDER BY code')
  const assignments = await readCourseAssignments(db)
  const rooms = await readCourseRooms(db)
  const byCourse = new Map()
  for (const row of assignments) byCourse.set(row.course_code, [...(byCourse.get(row.course_code) ?? []), row])
  const roomsByCourse = new Map()
  for (const row of rooms) roomsByCourse.set(row.course_code, [...(roomsByCourse.get(row.course_code) ?? []), row])
  return courses.recordset.map((course) => toCourse(course, byCourse.get(course.code) ?? [], roomsByCourse.get(course.code) ?? []))
}

async function getCourse(db, code) {
  const [r, assignments, rooms] = await Promise.all([
    run(db, 'SELECT code, name_en, name_ar, cohort_id, staff, lectures, sections FROM courses WHERE code = @code', { code: [sql.NVarChar(50), code] }),
    readCourseAssignments(db, code),
    readCourseRooms(db, code),
  ])
  return r.recordset[0] ? toCourse(r.recordset[0], assignments, rooms) : null
}

function courseFields(b = {}) {
  const en = str(b.en, 'English name')
  if (b.assignments !== undefined && (!b.assignments || typeof b.assignments !== 'object' || Array.isArray(b.assignments))) {
    throw new HttpError(400, 'assignments must map each session id to a staff code')
  }
  if (b.assignments && Object.keys(b.assignments).length > 200) throw new HttpError(400, 'Too many session assignments')
  if (b.roomAssignments !== undefined && (!b.roomAssignments || typeof b.roomAssignments !== 'object' || Array.isArray(b.roomAssignments))) {
    throw new HttpError(400, 'roomAssignments must map session ids to room lists')
  }
  const f = {
    code: str(b.code, 'Course code', { max: 50 }).toUpperCase(),
    en,
    ar: str(b.ar, 'Arabic name'),
    cohortId: int(b.cohortId, 'Cohort', 1, MAX_ID),
    staff: str(b.staff, 'Staff', { max: 500, required: false, fallback: DASH }),
    lectures: int(b.lectures, 'Lectures per week', 0, 6),
    sections: int(b.sections, 'Sections per week', 0, 6),
    assignments: b.assignments === undefined ? null : b.assignments,
    roomAssignments: b.roomAssignments === undefined ? null : b.roomAssignments,
  }
  if (f.lectures + f.sections < 1) throw new HttpError(400, 'A course needs at least one session per week')
  return f
}

function expectedCourseSessions(course, cohort) {
  const expected = new Map()
  for (let i = 1; i <= course.lectures; i++) expected.set(`${course.code}-L${i}`, 'lecture')
  for (let i = 1; i <= course.sections; i++) {
    for (let group = 1; group <= cohort.groups; group++) expected.set(`${course.code}-S${i}-G${group}`, 'section')
  }
  return expected
}

async function saveCourseAssignments(tx, course, cohort, assignments) {
  if (assignments === null) return // compatibility for old clients and legacy course data
  const expected = expectedCourseSessions(course, cohort)
  const entries = Object.entries(assignments).filter(([, code]) => code !== '' && code !== null && code !== undefined)
  for (const [sessionId] of entries) if (!expected.has(sessionId)) throw new HttpError(400, `Unknown session assignment: ${sessionId}`)
  await run(tx, 'DELETE FROM course_session_staff WHERE course_code = @code', { code: [sql.NVarChar(50), course.code] })
  for (const [sessionId, staffCodeValue] of entries) {
    const staffCode = str(staffCodeValue, 'Staff code', { max: 50 })
    const doctor = await run(tx, `SELECT d.id, t.can_lecture, t.can_section FROM doctors d
      LEFT JOIN academic_titles t ON t.code = d.title WHERE d.staff_code = @code`, { code: [sql.NVarChar(50), staffCode] })
    if (!doctor.recordset[0]) throw new HttpError(400, `Staff member not found: ${staffCode}`)
    if (!(expected.get(sessionId) === 'lecture' ? doctor.recordset[0].can_lecture : doctor.recordset[0].can_section))
      throw new HttpError(400, 'Academic title does not allow this teaching type')
    await run(tx,
      'INSERT INTO course_session_staff (course_code, session_id, doctor_id, session_kind) VALUES (@course, @session, @doctor, @kind)',
      { course: [sql.NVarChar(50), course.code], session: [sql.NVarChar(60), sessionId], doctor: [sql.Int, doctor.recordset[0].id], kind: [sql.VarChar(10), expected.get(sessionId)] },
    )
  }
}

async function saveCourseRooms(tx, course, cohort, assignments) {
  if (assignments === null) return
  const expected = expectedCourseSessions(course, cohort)
  const rows = []
  for (const [session, ids] of Object.entries(assignments)) {
    if (!expected.has(session) || !Array.isArray(ids)) throw new HttpError(400, 'Invalid room assignment')
    for (const room of new Set(ids.map((value) => int(value, 'Room', 1, MAX_ID)))) rows.push({ session, room, kind: expected.get(session) })
  }
  if (rows.length > 2000) throw new HttpError(400, 'Too many room assignments')
  const rooms = await run(tx, 'SELECT id, use_for FROM rooms')
  const uses = new Map(rooms.recordset.map((room) => [room.id, room.use_for]))
  for (const row of rows) {
    if (!uses.has(row.room) || !['both', row.kind].includes(uses.get(row.room))) throw new HttpError(400, 'Room is missing or does not support this session type')
  }
  await run(tx, 'DELETE FROM course_session_rooms WHERE course_code = @code', { code: [sql.NVarChar(50), course.code] })
  for (let i = 0; i < rows.length; i += 200) {
    const request = tx.request()
    request.input('course', sql.NVarChar(50), course.code)
    const values = rows.slice(i, i + 200).map((row, index) => {
      request.input(`s${index}`, sql.NVarChar(60), row.session)
      request.input(`r${index}`, sql.Int, row.room)
      return `(@course, @s${index}, @r${index})`
    })
    await request.query(`INSERT INTO course_session_rooms (course_code, session_id, room_id) VALUES ${values.join(', ')}`)
  }
}

const courseParams = (f) => ({
  code: [sql.NVarChar(50), f.code],
  en: [sql.NVarChar(200), f.en],
  ar: [sql.NVarChar(200), f.ar],
  cohort: [sql.Int, f.cohortId],
  staff: [sql.NVarChar(500), f.staff],
  lectures: [sql.SmallInt, f.lectures],
  sections: [sql.SmallInt, f.sections],
})

// ---------------------------------------------------------------- rooms

const ROOM_TYPES = ['hall', 'class', 'lab']
const ROOM_USES = ['lecture', 'section', 'both']

function parseTags(text) {
  try {
    const list = JSON.parse(text ?? '[]')
    return Array.isArray(list) ? list.map(String) : []
  } catch {
    return []
  }
}

const toRoom = (r) => ({
  id: r.id,
  en: r.name,
  ar: r.name_ar,
  type: r.room_type,
  use: r.use_for,
  where: r.location,
  capacity: r.capacity,
  tags: parseTags(r.tags),
})

async function getRoom(db, id) {
  const r = await run(
    db,
    'SELECT id, name, name_ar, room_type, use_for, location, capacity, tags FROM rooms WHERE id = @id',
    { id: [sql.Int, id] },
  )
  return r.recordset[0] ? toRoom(r.recordset[0]) : null
}

function roomFields(b = {}) {
  const en = str(b.en, 'English name', { max: 100 })
  const tags = Array.isArray(b.tags) ? b.tags.map((t) => String(t).trim()).filter(Boolean) : []
  if (tags.length > 30 || tags.some((t) => t.length > 60)) throw new HttpError(400, 'Too many or too long equipment tags')
  return {
    en,
    ar: str(b.ar, 'Arabic name', { max: 100 }),
    type: oneOf(b.type, 'Type', ROOM_TYPES),
    use: oneOf(b.use, 'Used for', ROOM_USES),
    where: str(b.where, 'Location', { max: 200 }),
    capacity: int(b.capacity, 'Capacity', 1, 2000),
    tags,
  }
}

const roomParams = (f) => ({
  en: [sql.NVarChar(100), f.en],
  ar: [sql.NVarChar(100), f.ar],
  type: [sql.VarChar(5), f.type],
  use: [sql.VarChar(7), f.use],
  where: [sql.NVarChar(200), f.where],
  capacity: [sql.Int, f.capacity],
  tags: [sql.NVarChar(sql.MAX), JSON.stringify(f.tags)],
})

// ---------------------------------------------------------------- placements (the timetable board)

async function readPlacements(db) {
  const r = await run(db, 'SELECT session_id, day_idx, slot_idx, room_id FROM session_placements')
  return Object.fromEntries(r.recordset.map((p) => [p.session_id, { day: p.day_idx, slot: p.slot_idx, room: p.room_id }]))
}

// ---------------------------------------------------------------- availability

const STATUS_BY_LETTER = { P: 'preferred', A: 'available', V: 'avoid', U: 'unavailable' }
const LETTER_BY_STATUS = Object.fromEntries(Object.entries(STATUS_BY_LETTER).map(([letter, status]) => [status, letter]))
const RESTS = ['none', '30_minutes', 'one_period']

async function findDoctorId(db, code) {
  const r = await run(db, 'SELECT id FROM doctors WHERE staff_code = @code', { code: [sql.NVarChar(50), code] })
  if (!r.recordset[0]) throw new HttpError(404, 'Doctor not found')
  return r.recordset[0].id
}

async function pickSemesterId(db, value) {
  if (value === undefined || value === null || value === '') {
    const id = await currentSemesterId(db)
    if (id === null) throw new HttpError(409, 'There is no semester in the database yet')
    return id
  }
  const id = int(value, 'semesterId', 1, MAX_ID)
  const r = await run(db, 'SELECT id FROM semesters WHERE id = @id', { id: [sql.Int, id] })
  if (!r.recordset[0]) throw new HttpError(404, 'Semester not found')
  return id
}

// grid = 6 strings (Saturday first), one letter per period: P preferred, A available, V avoid, U unavailable
async function readAvailability(db, doctorId, semesterId) {
  const slots = await run(
    db,
    `SELECT t.day, t.period, a.status
     FROM time_slots t
     LEFT JOIN availability a ON a.slot_id = t.id AND a.doctor_id = @doctor AND a.semester_id = @semester
     ORDER BY t.day, t.period`,
    { doctor: [sql.Int, doctorId], semester: [sql.Int, semesterId] },
  )
  const rows = Array.from({ length: 6 }, () => Array(12).fill('A'))
  let saved = false
  for (const s of slots.recordset) {
    if (s.status) {
      saved = true
      rows[s.day - 1][s.period - 1] = LETTER_BY_STATUS[s.status]
    }
  }
  const prefs = await run(
    db,
    'SELECT max_consecutive, rest, notes FROM doctor_preferences WHERE doctor_id = @doctor AND semester_id = @semester',
    { doctor: [sql.Int, doctorId], semester: [sql.Int, semesterId] },
  )
  const p = prefs.recordset[0]
  return {
    semesterId,
    grid: rows.map((row) => row.join('')),
    saved: saved || Boolean(p),
    maxConsecutive: p?.max_consecutive ?? 2,
    rest: p?.rest ?? 'none',
    notes: p?.notes ?? '',
  }
}

function parseGrid(grid) {
  if (!Array.isArray(grid) || grid.length !== 6) throw new HttpError(400, 'grid must have 6 days')
  return grid.map((row) => {
    const text = Array.isArray(row) ? row.join('') : String(row)
    if (!/^[PAVU]{12}$/.test(text)) throw new HttpError(400, 'Each day needs 12 letters from P, A, V, U')
    return text
  })
}

async function saveAvailability(pool, doctorId, semesterId, body) {
  const grid = parseGrid(body.grid)
  const maxConsecutive = int(body.maxConsecutive, 'maxConsecutive', 1, 3)
  const rest = oneOf(body.rest, 'rest', RESTS)
  const notes = typeof body.notes === 'string' ? body.notes.slice(0, 4000) : ''
  const slots = await run(pool, 'SELECT id, day, period FROM time_slots')
  const slotId = new Map(slots.recordset.map((s) => [`${s.day}-${s.period}`, s.id]))

  await withTransaction(async (tx) => {
    await lock(tx, `availability:${doctorId}:${semesterId}`)
    await run(tx, 'DELETE FROM availability WHERE doctor_id = @doctor AND semester_id = @semester', {
      doctor: [sql.Int, doctorId], semester: [sql.Int, semesterId],
    })
    const request = tx.request()
    request.input('doctor', sql.Int, doctorId)
    request.input('semester', sql.Int, semesterId)
    const values = []
    grid.forEach((row, d) => {
      for (let p = 0; p < 12; p++) {
        const slot = slotId.get(`${d + 1}-${p + 1}`)
        if (slot === undefined) throw new HttpError(500, 'time_slots table is incomplete')
        request.input(`slot${d}_${p}`, sql.Int, slot)
        request.input(`status${d}_${p}`, sql.VarChar(11), STATUS_BY_LETTER[row[p]])
        values.push(`(@doctor, @semester, @slot${d}_${p}, @status${d}_${p})`)
      }
    })
    await request.query(`INSERT INTO availability (doctor_id, semester_id, slot_id, status) VALUES ${values.join(', ')}`)
    await run(tx,
      `MERGE doctor_preferences WITH (HOLDLOCK) AS t
       USING (SELECT @doctor AS doctor_id, @semester AS semester_id) AS s
         ON t.doctor_id = s.doctor_id AND t.semester_id = s.semester_id
       WHEN MATCHED THEN UPDATE SET max_consecutive = @maxc, rest = @rest, notes = @notes
       WHEN NOT MATCHED THEN INSERT (doctor_id, semester_id, max_consecutive, rest, notes)
         VALUES (@doctor, @semester, @maxc, @rest, @notes);`,
      {
        doctor: [sql.Int, doctorId], semester: [sql.Int, semesterId], maxc: [sql.SmallInt, maxConsecutive],
        rest: [sql.VarChar(10), rest], notes: [sql.NVarChar(sql.MAX), notes || null],
      },
    )
  })
  return readAvailability(pool, doctorId, semesterId)
}

// ---------------------------------------------------------------- routes

const id = (req) => int(req.params.id, 'id', 1, MAX_ID)

export const api = Router()

// Login and current session are the only public authentication operations.
api.post('/auth/login', async (req, res) => {
  const username = str(req.body?.username, 'Username', { max: 80 }).toLowerCase()
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  const pool = await getPool()
  const result = await run(pool,
    `SELECT u.id, u.username, u.password_hash, u.role, u.doctor_id, u.is_active, u.session_version,
            d.staff_code, d.name_en
     FROM auth_users u LEFT JOIN doctors d ON d.id = u.doctor_id
     WHERE LOWER(u.username) = @username`,
    { username: [sql.NVarChar(80), username] },
  )
  const user = result.recordset[0]
  if (!user || !user.is_active || !(await verifyPassword(password, user.password_hash))) throw new HttpError(401, 'Username or password is incorrect')
  setSessionCookie(res, makeSession(user))
  res.json({ id: user.id, username: user.username, role: user.role, doctorCode: user.staff_code, name: user.name_en ?? user.username })
})

api.post('/auth/logout', (req, res) => {
  clearSessionCookie(res)
  res.status(204).end()
})

api.get('/auth/me', requireAuth, (req, res) => res.json(req.user))

// Any signed-in account changes its own password: the current one is required and the new one is typed twice.
// Every other device is signed out (session_version changes); this one gets a fresh session.
const passwordFails = new Map() // account id -> { n, until }: 5 wrong current passwords lock this for 15 minutes

// Throws unless oldPassword is the account's current password.
async function assertCurrentPassword(pool, userId, oldPassword) {
  if (typeof oldPassword !== 'string' || !oldPassword) throw new HttpError(400, 'Enter your current password')
  const fails = passwordFails.get(userId) ?? { n: 0, until: 0 }
  if (fails.until > Date.now()) throw new HttpError(429, 'Too many wrong attempts. Try again in a few minutes.')
  const found = await run(pool, 'SELECT password_hash FROM auth_users WHERE id = @id', { id: [sql.Int, userId] })
  if (!(await verifyPassword(oldPassword, found.recordset[0]?.password_hash))) {
    fails.n += 1
    if (fails.n >= 5) Object.assign(fails, { n: 0, until: Date.now() + 15 * 60 * 1000 })
    passwordFails.set(userId, fails)
    throw new HttpError(400, 'The current password is wrong') // 400, not 401: the person stays signed in
  }
  passwordFails.delete(userId)
}
api.post('/auth/change-password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword, confirmPassword } = req.body ?? {}
  if (typeof oldPassword !== 'string' || !oldPassword) throw new HttpError(400, 'Enter your current password')
  const next = newPasswordOf(newPassword)
  if (next !== confirmPassword) throw new HttpError(400, 'The new password and its confirmation do not match')
  if (next === oldPassword) throw new HttpError(400, 'The new password must be different from the current one')
  const pool = await getPool()
  await assertCurrentPassword(pool, req.user.id, oldPassword)
  const updated = await run(pool,
    'UPDATE auth_users SET password_hash = @hash, session_version = session_version + 1 OUTPUT INSERTED.session_version WHERE id = @id',
    { id: [sql.Int, req.user.id], hash: [sql.NVarChar(200), await hashPassword(next)] },
  )
  setSessionCookie(res, makeSession({ id: req.user.id, session_version: updated.recordset[0].session_version }))
  res.json({ ok: true })
})

// Doctor routes only return that signed-in doctor's data. These are registered before the
// administrator-only middleware below; every other application route is admin-only.
api.get('/doctor/bootstrap', requireAuth, requireDoctor, async (req, res) => {
  const pool = await getPool()
  const [profile, semesters, courses, cohortRows, placementRows] = await Promise.all([
    run(pool, 'SELECT id, staff_code, name_en, name_ar, department, max_hours, title, email, day_off FROM doctors WHERE id = @id', { id: [sql.Int, req.user.doctorId] }),
    run(pool, 'SELECT TOP 1 id, name FROM semesters ORDER BY id DESC'),
    listCourses(pool),
    run(pool, 'SELECT id, year_level, dept, students, group_count FROM cohorts'),
    readPlacements(pool),
  ])
  const doctor = profile.recordset[0]
  if (!doctor) throw new HttpError(401, 'Doctor account is no longer linked to a profile')
  const ownName = (value) => String(value ?? '').toLowerCase().replace(/\b(prof|professor|assoc|assist|dr|eng|mr|mrs|ms)\b\.?/g, ' ').replace(/[.\u2014]/g, ' ').replace(/\s+/g, ' ').trim()
  const matches = new Set([ownName(doctor.name_en), ownName(doctor.name_ar)])
  const cohorts = cohortRows.recordset.map(toCohort)
  const sessions = buildSessions(courses, cohorts).filter((session) => Boolean(session.staffCode && session.staffCode === doctor.staff_code) || matches.has(ownName(session.staff)))
  const own = sessions.filter((session) => placementRows[session.id]).map((session) => ({ ...session, ...placementRows[session.id] }))
  const roomIds = [...new Set(own.map((session) => session.room))]
  let roomById = {}
  if (roomIds.length) {
    const rooms = await run(pool,
      `SELECT id, name, name_ar, room_type, use_for, location, capacity, tags FROM rooms WHERE id IN (${roomIds.map((_, i) => `@room${i}`).join(',')})`,
      Object.fromEntries(roomIds.map((roomId, i) => [`room${i}`, [sql.Int, roomId]])),
    )
    roomById = Object.fromEntries(rooms.recordset.map((room) => [room.id, toRoom(room)]))
  }
  const semesterId = semesters.recordset.at(-1)?.id ?? null
  res.json({
    scheduleSettings: await readScheduleSettings(pool),
    doctor: toPortalDoctor(doctor),
    semesters: semesters.recordset,
    semesterId,
    availability: semesterId ? await readAvailability(pool, doctor.id, semesterId) : null,
    schedule: own.map((session) => ({
      id: session.id, code: session.code, title: session.title, titleAr: session.titleAr,
      kind: session.kind, group: session.group, day: session.day, slot: session.slot,
      room: session.room, roomInfo: roomById[session.room] ?? null,
    })),
  })
})

api.get('/doctor/change-requests', requireAuth, requireDoctor, async (req, res) => {
  const r = await run(await getPool(),
    `SELECT id, session_id, requested_day, requested_slot, reason, status, admin_note, created_at, reviewed_at
     FROM doctor_change_requests WHERE doctor_id = @doctor ORDER BY created_at DESC`,
    { doctor: [sql.Int, req.user.doctorId] },
  )
  res.json(r.recordset)
})

api.put('/doctor/availability', requireAuth, requireDoctor, async (req, res) => {
  const pool = await getPool()
  const semesterId = await pickSemesterId(pool, req.body?.semesterId)
  res.json(await saveAvailability(pool, req.user.doctorId, semesterId, req.body ?? {}))
})

api.post('/doctor/change-requests', requireAuth, requireDoctor, async (req, res) => {
  const sessionId = str(req.body?.sessionId, 'Session', { max: 60 })
  const day = int(req.body?.day, 'Day', 0, 5)
  const slot = int(req.body?.slot, 'Period', 0, 11)
  const reason = str(req.body?.reason, 'Reason', { max: 1000 })
  const pool = await getPool()
  const bootstrap = await run(pool,
    'SELECT d.id, d.name_en, d.name_ar FROM doctors d WHERE d.id = @doctor',
    { doctor: [sql.Int, req.user.doctorId] },
  )
  const courses = await listCourses(pool)
  const cohortRows = await run(pool, 'SELECT id, year_level, dept, students, group_count FROM cohorts')
  const name = (v) => String(v ?? '').toLowerCase().replace(/\b(prof|professor|assoc|assist|dr|eng|mr|mrs|ms)\b\.?/g, ' ').replace(/[.\u2014]/g, ' ').replace(/\s+/g, ' ').trim()
  const doctor = bootstrap.recordset[0]
  const ownNames = new Set([name(doctor?.name_en), name(doctor?.name_ar)])
  const session = buildSessions(courses, cohortRows.recordset.map(toCohort)).find((s) => s.id === sessionId && (Boolean(s.staffCode && s.staffCode === req.user.doctorCode) || ownNames.has(name(s.staff))))
  if (!session) throw new HttpError(404, 'Your session was not found')
  const semesterId = await currentSemesterId(pool)
  if (!semesterId) throw new HttpError(409, 'There is no semester in the database yet')
  const inserted = await run(pool,
    `INSERT INTO doctor_change_requests (doctor_id, semester_id, session_id, requested_day, requested_slot, reason)
     OUTPUT INSERTED.id, INSERTED.session_id, INSERTED.requested_day, INSERTED.requested_slot, INSERTED.reason, INSERTED.status, INSERTED.created_at
     VALUES (@doctor, @semester, @session, @day, @slot, @reason)`,
    { doctor: [sql.Int, req.user.doctorId], semester: [sql.Int, semesterId], session: [sql.NVarChar(60), sessionId], day: [sql.SmallInt, day], slot: [sql.SmallInt, slot], reason: [sql.NVarChar(1000), reason] },
  )
  res.status(201).json(inserted.recordset[0])
})

// What the doctor pages show about the signed-in doctor.
const toPortalDoctor = (r) => ({
  id: r.id,
  code: r.staff_code,
  name: r.name_en,
  nameAr: r.name_ar,
  department: r.department,
  title: r.title,
  maxHours: r.max_hours,
  email: r.email,
  off: r.day_off,
})

// A signed-in doctor edits their own details: email, Arabic name and academic title.
// The English name, department, weekly hours and day off stay with the administrator, because the course assignments
// and the scheduler find a doctor by them.
api.put('/doctor/profile', requireAuth, requireDoctor, async (req, res) => {
  const b = req.body ?? {}
  const email = str(b.email, 'Email', { max: 254 })
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, 'Email is not valid')
  const pool = await getPool()
  await run(pool, 'UPDATE doctors SET name_ar = @ar, email = @email, title = @title WHERE id = @id', {
    id: [sql.Int, req.user.doctorId],
    ar: [sql.NVarChar(200), str(b.ar, 'Arabic name', { max: 200 })],
    email: [sql.NVarChar(254), email],
    title: [sql.NVarChar(50), str(b.title, 'Title', { max: 50 })],
  })
  const r = await run(pool, 'SELECT id, staff_code, name_en, name_ar, department, max_hours, title, email, day_off FROM doctors WHERE id = @id', { id: [sql.Int, req.user.doctorId] })
  res.json(toPortalDoctor(r.recordset[0]))
})

api.get('/doctor-users', requireAuth, requireAdmin, async (req, res) => {
  const r = await run(await getPool(),
    `SELECT u.id, u.username, u.role, u.is_active, u.created_at, d.staff_code, d.name_en, d.name_ar
     FROM auth_users u LEFT JOIN doctors d ON d.id = u.doctor_id ORDER BY u.role, u.username`,
  )
  res.json(r.recordset)
})

api.post('/doctor-users', requireAuth, requireAdmin, async (req, res) => {
  const role = oneOf(req.body?.role ?? 'doctor', 'Role', ['admin', 'doctor'])
  const username = str(req.body?.username, 'Username', { max: 80 }).toLowerCase()
  if (!/^[a-z0-9._-]{3,80}$/.test(username)) throw new HttpError(400, 'Username must use 3-80 letters, numbers, dots, underscores or hyphens')
  const password = req.body?.password
  if (typeof password !== 'string' || password.length < 6 || password.length > 200) throw new HttpError(400, 'Initial password must be 6-200 characters')
  const pool = await getPool()
  let doctorId = null
  let code = null
  const given = typeof req.body?.doctorCode === 'string' ? req.body.doctorCode.trim() : ''
  if (role === 'doctor' && !given) throw new HttpError(400, 'Choose the doctor this account belongs to')
  if (given) {
    code = str(given, 'Doctor', { max: 50 })
    const doctor = await run(pool, 'SELECT id FROM doctors WHERE staff_code = @code', { code: [sql.NVarChar(50), code] })
    if (!doctor.recordset[0]) throw new HttpError(404, 'Doctor not found')
    doctorId = doctor.recordset[0].id
  }
  await run(pool,
    'INSERT INTO auth_users (username, password_hash, role, doctor_id) VALUES (@username, @hash, @role, @doctor)',
    { username: [sql.NVarChar(80), username], hash: [sql.NVarChar(200), await hashPassword(password)], role: [sql.VarChar(10), role], doctor: [sql.Int, doctorId] },
  )
  res.status(201).json({ username, role, doctorCode: code, active: true })
})

// Edit an account. Every field is optional: isActive (enable / disable), username, role (admin | doctor),
// doctorCode (a staff code links the account to that doctor, "" removes the link; a doctor account always needs one)
// and password (6-200 characters, sent with confirmPassword; for your own account also oldPassword and 8+ characters).
// Any change signs that account out everywhere (session_version). Editing your own account keeps this device signed in.
api.put('/doctor-users/:id', requireAuth, requireAdmin, async (req, res) => {
  const accountId = id(req)
  const b = req.body ?? {}
  const pool = await getPool()
  const found = await run(pool, 'SELECT id, role, is_active, doctor_id FROM auth_users WHERE id = @id', { id: [sql.Int, accountId] })
  const target = found.recordset[0]
  if (!target) throw new HttpError(404, 'Account not found')

  const active = b.isActive === undefined ? Boolean(target.is_active) : b.isActive
  if (typeof active !== 'boolean') throw new HttpError(400, 'isActive must be true or false')
  if (accountId === req.user.id && !active) throw new HttpError(409, 'You cannot disable your own administrator account')

  let username = null
  if (b.username !== undefined) {
    username = str(b.username, 'Username', { max: 80 }).toLowerCase()
    if (!/^[a-z0-9._-]{3,80}$/.test(username)) throw new HttpError(400, 'Username must use 3-80 letters, numbers, dots, underscores or hyphens')
  }
  const role = b.role === undefined ? target.role : oneOf(b.role, 'Role', ['admin', 'doctor'])
  if (accountId === req.user.id && role !== 'admin') throw new HttpError(409, 'You cannot change your own role')
  let doctorId = null
  let clearDoctor = false
  if (typeof b.doctorCode === 'string' && b.doctorCode.trim() !== '') {
    const doctor = await run(pool, 'SELECT id FROM doctors WHERE staff_code = @code', { code: [sql.NVarChar(50), str(b.doctorCode, 'Doctor', { max: 50 })] })
    if (!doctor.recordset[0]) throw new HttpError(404, 'Doctor not found')
    doctorId = doctor.recordset[0].id
  } else if (b.doctorCode === '') {
    if (role === 'doctor') throw new HttpError(400, 'A doctor account needs a doctor. Change the type to Administrator to remove the link.')
    clearDoctor = true
  } else if (role === 'doctor' && !target.doctor_id) {
    throw new HttpError(400, 'Choose the doctor this account belongs to')
  }
  const password = b.password
  if (password !== undefined) {
    const self = accountId === req.user.id
    if (self) newPasswordOf(password)
    else if (typeof password !== 'string' || password.length < 6 || password.length > 200) throw new HttpError(400, 'New password must be 6-200 characters')
    if (b.confirmPassword !== password) throw new HttpError(400, 'The new password and its confirmation do not match')
    if (self) {
      await assertCurrentPassword(pool, accountId, b.oldPassword) // your own password needs the old one; someone else's cannot
      if (password === b.oldPassword) throw new HttpError(400, 'The new password must be different from the current one')
    }
  }
  const hash = password === undefined ? null : await hashPassword(password)

  const r = await run(pool,
    `UPDATE auth_users SET is_active = @active, role = @role, username = COALESCE(@username, username),
                          doctor_id = CASE WHEN @clear = 1 THEN NULL ELSE COALESCE(@doctor, doctor_id) END,
                          password_hash = COALESCE(@hash, password_hash), session_version = session_version + 1
     OUTPUT INSERTED.id, INSERTED.username, INSERTED.role, INSERTED.is_active, INSERTED.doctor_id, INSERTED.session_version
     WHERE id = @id`,
    {
      id: [sql.Int, accountId], active: [sql.Bit, active], role: [sql.VarChar(10), role], username: [sql.NVarChar(80), username],
      doctor: [sql.Int, doctorId], clear: [sql.Bit, clearDoctor], hash: [sql.NVarChar(200), hash],
    },
  )
  const { session_version: version, ...account } = r.recordset[0]
  if (accountId === req.user.id) setSessionCookie(res, makeSession({ id: accountId, session_version: version }))
  res.json(account)
})

// Delete an account (the doctor stays). You cannot delete the account you are signed in with.
api.delete('/doctor-users/:id', requireAuth, requireAdmin, async (req, res) => {
  const accountId = id(req)
  if (accountId === req.user.id) throw new HttpError(409, 'You cannot delete your own account')
  const r = await run(await getPool(), 'DELETE FROM auth_users WHERE id = @id', { id: [sql.Int, accountId] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Account not found')
  res.status(204).end()
})

api.get('/change-requests', requireAuth, requireAdmin, async (req, res) => {
  const r = await run(await getPool(),
    `SELECT cr.id, cr.doctor_id, cr.semester_id, cr.session_id, cr.requested_day, cr.requested_slot,
            cr.reason, cr.status, cr.admin_note, cr.created_at, cr.reviewed_at,
            d.staff_code, d.name_en, d.name_ar, p.day_idx AS current_day, p.slot_idx AS current_slot, p.room_id AS current_room
     FROM doctor_change_requests cr
     JOIN doctors d ON d.id = cr.doctor_id
     LEFT JOIN session_placements p ON p.session_id = cr.session_id
     ORDER BY CASE WHEN cr.status = 'pending' THEN 0 ELSE 1 END, cr.created_at DESC`,
  )
  res.json(r.recordset)
})

api.put('/change-requests/:id', requireAuth, requireAdmin, async (req, res) => {
  const requestId = id(req)
  const status = oneOf(req.body?.status, 'Status', ['approved', 'rejected'])
  const note = str(req.body?.adminNote, 'Admin note', { max: 1000, required: false, fallback: '' })
  const pool = await getPool()
  await withTransaction(async (tx) => {
    await lock(tx, `change_request:${requestId}`)
    const r = await run(tx,
      `SELECT cr.*, d.name_en, d.name_ar FROM doctor_change_requests cr
       JOIN doctors d ON d.id = cr.doctor_id WHERE cr.id = @id`,
      { id: [sql.Int, requestId] },
    )
    const change = r.recordset[0]
    if (!change) throw new HttpError(404, 'Change request not found')
    if (change.status !== 'pending') throw new HttpError(409, 'This request has already been reviewed')

    if (status === 'approved') {
      await lock(tx, 'session_placements')
      const courses = await listCourses(tx)
      const settings = await readScheduleSettings(tx)
      const period = settings.periods[change.requested_slot]
      if (!settings.days.includes(change.requested_day) || !period) throw new HttpError(409, 'Requested time is outside the schedule settings')
      const cohortRows = await run(tx, 'SELECT id, year_level, dept, students, group_count FROM cohorts')
      const placementRows = await readPlacements(tx)
      const roomRows = await run(tx, 'SELECT id, name, name_ar, room_type, use_for, location, capacity, tags FROM rooms')
      const key = (v) => String(v ?? '').toLowerCase().replace(/\b(prof|professor|assoc|assist|dr|eng|mr|mrs|ms)\b\.?/g, ' ').replace(/[.\u2014]/g, ' ').replace(/\s+/g, ' ').trim()
      const names = new Set([key(change.name_en), key(change.name_ar)])
      const sessions = buildSessions(courses, cohortRows.recordset.map(toCohort))
      const target = sessions.find((session) => session.id === change.session_id && (Boolean(session.staffCode && session.staffCode === req.user.doctorCode) || names.has(key(session.staff))))
      if (target && period.kind !== 'both' && period.kind !== target.kind) throw new HttpError(409, 'Period does not support this session type')
      if (!target) throw new HttpError(409, 'The requested session is no longer assigned to this doctor')
      const roomById = new Map(roomRows.recordset.map((room) => [room.id, toRoom(room)]))
      const board = sessions.filter((session) => placementRows[session.id]).map((session) => ({ ...session, ...placementRows[session.id] })).filter((session) => session.id !== target.id)
      const candidates = [...roomById.values()].filter((room) => fits(room, target)).sort((a, b) => a.capacity - b.capacity)
      const selectedRoom = candidates.find((room) => !findProblems([...board, { ...target, day: change.requested_day, slot: change.requested_slot, room: room.id }], roomById).has(target.id))
      if (!selectedRoom) throw new HttpError(409, 'No room is available for that time without a scheduling conflict')
      await run(tx,
        `MERGE session_placements AS p USING (SELECT @session AS session_id) AS x ON p.session_id = x.session_id
         WHEN MATCHED THEN UPDATE SET day_idx = @day, slot_idx = @slot, room_id = @room
         WHEN NOT MATCHED THEN INSERT (session_id, day_idx, slot_idx, room_id) VALUES (@session, @day, @slot, @room);`,
        { session: [sql.NVarChar(60), change.session_id], day: [sql.SmallInt, change.requested_day], slot: [sql.SmallInt, change.requested_slot], room: [sql.Int, selectedRoom.id] },
      )
    }
    await run(tx,
      `UPDATE doctor_change_requests SET status = @status, admin_note = @note, reviewed_by = @admin, reviewed_at = SYSDATETIME() WHERE id = @id`,
      { id: [sql.Int, requestId], status: [sql.VarChar(10), status], note: [sql.NVarChar(1000), note || null], admin: [sql.Int, req.user.id] },
    )
  })
  res.json({ id: requestId, status })
})

api.use(requireAuth, requireAdmin)

api.get('/health', async (req, res) => {
  const pool = await getPool()
  await run(pool, 'SELECT 1 AS ok')
  res.json({ ok: true })
})

// Everything the app needs on first load, in one request.
api.get('/bootstrap', async (req, res) => {
  const pool = await getPool()
  const [semesters, doctors, cohorts, courses, rooms, placements] = await Promise.all([
    run(pool, 'SELECT id, name, published_at FROM semesters ORDER BY id'),
    listDoctors(pool),
    run(pool, 'SELECT id, year_level, dept, students, group_count FROM cohorts ORDER BY year_level, dept'),
    listCourses(pool),
    run(pool, 'SELECT id, name, name_ar, room_type, use_for, location, capacity, tags FROM rooms ORDER BY id'),
    readPlacements(pool),
  ])
  res.json({
    scheduleSettings: await readScheduleSettings(pool),
    semesters: semesters.recordset.map(toSemester),
    departments: await listDepartments(pool),
    academicTitles: await listAcademicTitles(pool),
    weights: await readWeights(pool, semesters.recordset.at(-1)?.id ?? null),
    doctors,
    cohorts: cohorts.recordset.map(toCohort),
    courses,
    rooms: rooms.recordset.map(toRoom),
    placements,
  })
})

// ---- doctors
api.post('/doctors', async (req, res) => {
  const f = doctorFields(req.body)
  const pool = await getPool()
  let code = ''
  for (let tries = 0; tries < 10 && !code; tries++) {
    const candidate = `FAC-${1000 + Math.floor(Math.random() * 9000)}`
    const taken = await run(pool, 'SELECT 1 AS x FROM doctors WHERE staff_code = @code', { code: [sql.NVarChar(50), candidate] })
    if (!taken.recordset.length) code = candidate
  }
  if (!code) throw new HttpError(500, 'Could not make a staff code, try again')
  await run(
    pool,
    `INSERT INTO doctors (staff_code, name_en, name_ar, email, department, max_hours, title, courses, day_off, load_hours)
     VALUES (@code, @en, @ar, @email, @dept, @max, @title, @courses, @off, 0)`,
    { code: [sql.NVarChar(50), code], ...doctorParams(f) },
  )
  res.status(201).json((await listDoctors(pool, code))[0])
})

api.put('/doctors/:code', async (req, res) => {
  const code = str(req.params.code, 'code', { max: 50 })
  const f = doctorFields(req.body)
  const pool = await getPool()
  const r = await run(
    pool,
    `UPDATE doctors SET name_en = @en, name_ar = @ar, email = @email, department = @dept, max_hours = @max,
                        title = @title, courses = @courses, day_off = @off
     WHERE staff_code = @code`,
    { code: [sql.NVarChar(50), code], ...doctorParams(f) },
  )
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Doctor not found')
  res.json((await listDoctors(pool, code))[0])
})

api.delete('/doctors/:code', async (req, res) => {
  const code = str(req.params.code, 'code', { max: 50 })
  const pool = await getPool()
  const r = await run(pool, 'DELETE FROM doctors WHERE staff_code = @code', { code: [sql.NVarChar(50), code] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Doctor not found')
  res.status(204).end()
})

// ---- cohorts
api.post('/cohorts', async (req, res) => {
  const f = cohortFields(req.body)
  const pool = await getPool()
  const r = await run(
    pool,
    `INSERT INTO cohorts (year_level, dept, students, group_count) OUTPUT INSERTED.id
     VALUES (@level, @dept, @students, @groups)`,
    cohortParams(f),
  )
  res.status(201).json(await getCohort(pool, r.recordset[0].id))
})

api.put('/cohorts/:id', async (req, res) => {
  const cohortId = id(req)
  const f = cohortFields(req.body)
  await withTransaction(async (tx) => {
    const r = await run(
      tx,
      'UPDATE cohorts SET year_level = @level, dept = @dept, students = @students, group_count = @groups WHERE id = @id',
      { id: [sql.Int, cohortId], ...cohortParams(f) },
    )
    if (!r.rowsAffected[0]) throw new HttpError(404, 'Cohort not found')
    // the courses keep a copy of the cohort's level and department
    await run(tx, 'UPDATE courses SET year_level = @level, department = @dept WHERE cohort_id = @id', {
      id: [sql.Int, cohortId],
      level: [sql.SmallInt, f.level],
      dept: [sql.NVarChar(100), f.dept],
    })
  })
  res.json(await getCohort(await getPool(), cohortId))
})

api.delete('/cohorts/:id', async (req, res) => {
  const cohortId = id(req)
  const pool = await getPool()
  const used = await run(pool, 'SELECT COUNT(*) AS n FROM courses WHERE cohort_id = @id', { id: [sql.Int, cohortId] })
  if (used.recordset[0].n > 0) throw new HttpError(409, `${used.recordset[0].n} course(s) belong to this cohort. Delete or move them first.`)
  const r = await run(pool, 'DELETE FROM cohorts WHERE id = @id', { id: [sql.Int, cohortId] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Cohort not found')
  res.status(204).end()
})

const toDepartment = (r) => ({ code: r.code, en: r.name_en, ar: r.name_ar })
async function listAcademicTitles(db) {
  const r = await run(db, 'SELECT code, name_en, name_ar, can_lecture, can_section FROM academic_titles ORDER BY name_en')
  return r.recordset.map((x) => ({ code: x.code, en: x.name_en, ar: x.name_ar, lecture: Boolean(x.can_lecture), section: Boolean(x.can_section) }))
}
function titleFields(b = {}) {
  if (typeof b.lecture !== 'boolean' || typeof b.section !== 'boolean') throw new HttpError(400, 'Choose teaching types')
  return { en: str(b.en, 'English name', { max: 100 }), ar: str(b.ar, 'Arabic name', { max: 100 }), lecture: b.lecture, section: b.section }
}
api.post('/academic-titles', async (req, res) => {
  const code = str(req.body?.code, 'Code', { max: 50 })
  const f = titleFields(req.body)
  await run(await getPool(), 'INSERT INTO academic_titles (code, name_en, name_ar, can_lecture, can_section) VALUES (@code,@en,@ar,@lecture,@section)',
    { code: [sql.NVarChar(50), code], en: [sql.NVarChar(100), f.en], ar: [sql.NVarChar(100), f.ar], lecture: [sql.Bit, f.lecture], section: [sql.Bit, f.section] })
  res.status(201).json({ code, ...f })
})
api.put('/academic-titles/:code', async (req, res) => {
  const code = str(req.params.code, 'Code', { max: 50 }), f = titleFields(req.body)
  const pool = await getPool()
  const used = await run(pool, `SELECT COUNT(*) AS n FROM course_session_staff s JOIN doctors d ON d.id=s.doctor_id
    WHERE d.title=@code AND ((s.session_kind='lecture' AND @lecture=0) OR (s.session_kind='section' AND @section=0))`,
    { code: [sql.NVarChar(50), code], lecture: [sql.Bit, f.lecture], section: [sql.Bit, f.section] })
  if (used.recordset[0].n) throw new HttpError(409, 'Existing teaching assignments use this type')
  const r = await run(pool, 'UPDATE academic_titles SET name_en=@en, name_ar=@ar, can_lecture=@lecture, can_section=@section WHERE code=@code',
    { code: [sql.NVarChar(50), code], en: [sql.NVarChar(100), f.en], ar: [sql.NVarChar(100), f.ar], lecture: [sql.Bit, f.lecture], section: [sql.Bit, f.section] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Title not found')
  res.json({ code, ...f })
})
api.delete('/academic-titles/:code', async (req, res) => {
  const code = str(req.params.code, 'Code', { max: 50 }), pool = await getPool()
  const used = await run(pool, 'SELECT COUNT(*) AS n FROM doctors WHERE title=@code', { code: [sql.NVarChar(50), code] })
  if (used.recordset[0].n) throw new HttpError(409, 'Title is used by faculty members')
  const r = await run(pool, 'DELETE FROM academic_titles WHERE code=@code', { code: [sql.NVarChar(50), code] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Title not found')
  res.status(204).end()
})
async function listDepartments(db) {
  return (await run(db, 'SELECT code, name_en, name_ar FROM departments ORDER BY code')).recordset.map(toDepartment)
}
api.post('/departments', async (req, res) => {
  const code = str(req.body?.code, 'Code', { max: 100 }).toUpperCase()
  const en = str(req.body?.en, 'English name'), ar = str(req.body?.ar, 'Arabic name')
  await run(await getPool(), 'INSERT INTO departments (code, name_en, name_ar) VALUES (@code, @en, @ar)',
    { code: [sql.NVarChar(100), code], en: [sql.NVarChar(200), en], ar: [sql.NVarChar(200), ar] })
  res.status(201).json({ code, en, ar })
})
api.put('/departments/:code', async (req, res) => {
  const code = str(req.params.code, 'Code', { max: 100 })
  const en = str(req.body?.en, 'English name'), ar = str(req.body?.ar, 'Arabic name')
  const r = await run(await getPool(), 'UPDATE departments SET name_en=@en, name_ar=@ar WHERE code=@code',
    { code: [sql.NVarChar(100), code], en: [sql.NVarChar(200), en], ar: [sql.NVarChar(200), ar] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Department not found')
  res.json({ code, en, ar })
})
api.delete('/departments/:code', async (req, res) => {
  const code = str(req.params.code, 'Code', { max: 100 })
  const pool = await getPool()
  const used = await run(pool, 'SELECT (SELECT COUNT(*) FROM cohorts WHERE dept=@code) + (SELECT COUNT(*) FROM doctors WHERE department=@code) AS n', { code: [sql.NVarChar(100), code] })
  if (used.recordset[0].n) throw new HttpError(409, 'Department is in use')
  const r = await run(pool, 'DELETE FROM departments WHERE code=@code', { code: [sql.NVarChar(100), code] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Department not found')
  res.status(204).end()
})

// ---- courses
async function requireCohort(db, cohortId) {
  const cohort = await getCohort(db, cohortId)
  if (!cohort) throw new HttpError(400, 'Cohort not found')
  return cohort
}

api.post('/courses', async (req, res) => {
  const f = courseFields(req.body)
  const pool = await getPool()
  const cohort = await requireCohort(pool, f.cohortId)
  await withTransaction(async (tx) => {
    await run(
      tx,
      `INSERT INTO courses (code, name_en, name_ar, department, year_level, cohort_id, lectures, sections, staff)
       SELECT @code, @en, @ar, c.dept, c.year_level, c.id, @lectures, @sections, @staff FROM cohorts c WHERE c.id = @cohort`,
      courseParams(f),
    )
    await saveCourseAssignments(tx, f, cohort, f.assignments)
    await saveCourseRooms(tx, f, cohort, f.roomAssignments)
  })
  res.status(201).json(await getCourse(pool, f.code))
})

// :code is the current code. The body may carry a new one.
api.put('/courses/:code', async (req, res) => {
  const oldCode = str(req.params.code, 'code', { max: 50 })
  const f = courseFields(req.body)
  const pool = await getPool()
  const cohort = await requireCohort(pool, f.cohortId)
  await withTransaction(async (tx) => {
    const r = await run(
      tx,
      `UPDATE x SET code = @code, name_en = @en, name_ar = @ar, department = c.dept, year_level = c.year_level,
                    cohort_id = c.id, lectures = @lectures, sections = @sections, staff = @staff
       FROM courses x CROSS JOIN cohorts c
       WHERE x.code = @old AND c.id = @cohort`,
      { old: [sql.NVarChar(50), oldCode], ...courseParams(f) },
    )
    if (!r.rowsAffected[0]) throw new HttpError(404, 'Course not found')
    await saveCourseAssignments(tx, f, cohort, f.assignments)
    await saveCourseRooms(tx, f, cohort, f.roomAssignments)
  })
  res.json(await getCourse(pool, f.code))
})

api.delete('/courses/:code', async (req, res) => {
  const code = str(req.params.code, 'code', { max: 50 })
  const pool = await getPool()
  const r = await run(pool, 'DELETE FROM courses WHERE code = @code', { code: [sql.NVarChar(50), code] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Course not found')
  res.status(204).end()
})

// ---- rooms
api.post('/rooms', async (req, res) => {
  const f = roomFields(req.body)
  const pool = await getPool()
  const r = await run(
    pool,
    `INSERT INTO rooms (name, name_ar, room_type, use_for, location, capacity, tags) OUTPUT INSERTED.id
     VALUES (@en, @ar, @type, @use, @where, @capacity, @tags)`,
    roomParams(f),
  )
  res.status(201).json(await getRoom(pool, r.recordset[0].id))
})

api.put('/rooms/:id', async (req, res) => {
  const roomId = id(req)
  const f = roomFields(req.body)
  const pool = await getPool()
  const r = await run(
    pool,
    `UPDATE rooms SET name = @en, name_ar = @ar, room_type = @type, use_for = @use, location = @where,
                      capacity = @capacity, tags = @tags
     WHERE id = @id`,
    { id: [sql.Int, roomId], ...roomParams(f) },
  )
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Room not found')
  res.json(await getRoom(pool, roomId))
})

// A room assigned to course sessions must be removed from those assignments first.
api.delete('/rooms/:id', async (req, res) => {
  const pool = await getPool()
  const roomId = id(req)
  const used = await run(pool, 'SELECT COUNT(*) AS n FROM course_session_rooms WHERE room_id = @id', { id: [sql.Int, roomId] })
  if (used.recordset[0].n) throw new HttpError(409, 'This room is assigned to course sessions. Remove those assignments first.')
  const r = await run(pool, 'DELETE FROM rooms WHERE id = @id', { id: [sql.Int, roomId] })
  if (!r.rowsAffected[0]) throw new HttpError(404, 'Room not found')
  res.status(204).end()
})

// ---- placements: the whole board is saved in one transaction, so it is never half saved
api.get('/placements', async (req, res) => {
  res.json(await readPlacements(await getPool()))
})

api.put('/placements', async (req, res) => {
  const input = req.body?.placements
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'placements must be an object')
  const rows = Object.entries(input).map(([sessionId, p]) => ({
    id: str(sessionId, 'session id', { max: 60 }),
    day: int(p?.day, 'day', 0, 5),
    slot: int(p?.slot, 'slot', 0, 11),
    room: int(p?.room, 'room', 1, MAX_ID),
  }))

  await withTransaction(async (tx) => {
    await lock(tx, 'session_placements')
    const previous = await readPlacements(tx)
    const restrictions = await readCourseRooms(tx)
    const settings = await readScheduleSettings(tx)
    const allowed = new Map()
    for (const row of restrictions) {
      if (!allowed.has(row.session_id)) allowed.set(row.session_id, new Set())
      allowed.get(row.session_id).add(row.room_id)
    }
    for (const row of rows) {
      const old = previous[row.id]
      if (old && old.day === row.day && old.slot === row.slot && old.room === row.room) continue
      if (!settings.days.includes(row.day) || !settings.periods[row.slot]) throw new HttpError(400, 'Day or period is outside the schedule settings')
      if (allowed.has(row.id) && !allowed.get(row.id).has(row.room)) throw new HttpError(409, 'This room is not assigned to the session')
    }
    await run(tx, 'DELETE FROM session_placements')
    for (let i = 0; i < rows.length; i += 200) {
      const request = tx.request()
      const values = rows.slice(i, i + 200).map((row, n) => {
        request.input(`i${n}`, sql.NVarChar(60), row.id)
        request.input(`d${n}`, sql.SmallInt, row.day)
        request.input(`s${n}`, sql.SmallInt, row.slot)
        request.input(`r${n}`, sql.Int, row.room)
        return `(@i${n}, @d${n}, @s${n}, @r${n})`
      })
      await request.query(`INSERT INTO session_placements (session_id, day_idx, slot_idx, room_id) VALUES ${values.join(', ')}`)
    }
  })
  res.json({ saved: rows.length })
})

// ---- availability
// All doctors' availability of one semester in one request, for the scheduler.
// { staffCode: [6 strings, one per day (Saturday first), one letter per period] }. A doctor who saved nothing is left out.
api.get('/availability', async (req, res) => {
  const pool = await getPool()
  const semesterId = await pickSemesterId(pool, req.query.semesterId)
  const r = await run(
    pool,
    `SELECT d.staff_code, t.day, t.period, a.status
     FROM availability a
     JOIN doctors d ON d.id = a.doctor_id
     JOIN time_slots t ON t.id = a.slot_id
     WHERE a.semester_id = @semester`,
    { semester: [sql.Int, semesterId] },
  )
  const grids = {}
  for (const row of r.recordset) {
    grids[row.staff_code] ??= Array.from({ length: 6 }, () => Array(12).fill('A'))
    grids[row.staff_code][row.day - 1][row.period - 1] = LETTER_BY_STATUS[row.status]
  }
  res.json(Object.fromEntries(Object.entries(grids).map(([code, rows]) => [code, rows.map((row) => row.join(''))])))
})

// ---- constraint weights (the soft rules of the scheduler, saved per semester)
api.put('/schedule-settings', async (req, res) => {
  const { days, periods } = req.body ?? {}
  if (!Array.isArray(days) || !days.length || days.some((d) => !Number.isInteger(d) || d < 0 || d > 5) || new Set(days).size !== days.length)
    throw new HttpError(400, 'Select at least one valid day')
  if (!Array.isArray(periods) || periods.length < 1 || periods.length > 12) throw new HttpError(400, 'Choose between 1 and 12 periods')
  const minutes = (time) => typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : NaN
  let end = 0
  for (const p of periods) {
    const start = minutes(p.start), stop = minutes(p.end)
    if (!Number.isFinite(start) || !Number.isFinite(stop) || start < end || stop <= start || !['both', 'lecture', 'section'].includes(p.kind))
      throw new HttpError(400, 'Periods must be valid, ordered and non-overlapping')
    end = stop
  }
  const config = { days: [...days].sort((a,b) => a-b), periods: periods.map(({ start, end, kind }) => ({ start, end, kind })) }
  await withTransaction(async (tx) => {
    await lock(tx, 'session_placements')
    const board = await run(tx, 'SELECT COUNT(*) AS n FROM session_placements')
    if (board.recordset[0].n) throw new HttpError(409, 'Clear the timetable before changing its time settings')
    await run(tx, 'MERGE schedule_settings AS t USING (SELECT 1 AS id) AS s ON t.id=s.id WHEN MATCHED THEN UPDATE SET config=@config WHEN NOT MATCHED THEN INSERT (id, config) VALUES (1, @config);',
      { config: [sql.NVarChar(sql.MAX), JSON.stringify(config)] })
  })
  res.json(config)
})




api.get('/constraints', async (req, res) => {
  const pool = await getPool()
  res.json(await readWeights(pool, await pickSemesterId(pool, req.query.semesterId)))
})

api.put('/constraints', async (req, res) => {
  const input = req.body?.weights
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'weights must be an object')
  const entries = Object.keys(DEFAULT_WEIGHTS).map((key) => [key, int(input[key] ?? DEFAULT_WEIGHTS[key], key, 0, 100)])
  const pool = await getPool()
  const semesterId = await pickSemesterId(pool, req.body?.semesterId)
  await withTransaction(async (tx) => {
    await lock(tx, `constraint_weights:${semesterId}`)
    await run(tx, 'DELETE FROM constraint_weights WHERE semester_id = @semester', { semester: [sql.Int, semesterId] })
    const request = tx.request()
    request.input('semester', sql.Int, semesterId)
    const values = entries.map(([key, weight], i) => {
      request.input(`k${i}`, sql.VarChar(30), key)
      request.input(`w${i}`, sql.SmallInt, weight)
      return `(@semester, @k${i}, @w${i})`
    })
    await request.query(`INSERT INTO constraint_weights (semester_id, rule_key, weight) VALUES ${values.join(', ')}`)
  })
  res.json(await readWeights(pool, semesterId))
})

// ---- publish: marks the semester's timetable as published (DELETE takes it back)
api.post('/publish', async (req, res) => {
  const pool = await getPool()
  const semesterId = await pickSemesterId(pool, req.body?.semesterId)
  const board = await run(pool, 'SELECT COUNT(*) AS n FROM session_placements')
  if (board.recordset[0].n === 0) throw new HttpError(409, 'The timetable is empty, place some sessions first')
  const invalid = await run(pool, `SELECT TOP 1 p.session_id FROM session_placements p
    WHERE EXISTS (SELECT 1 FROM course_session_rooms r WHERE r.session_id = p.session_id)
      AND NOT EXISTS (SELECT 1 FROM course_session_rooms r WHERE r.session_id = p.session_id AND r.room_id = p.room_id)`)
  if (invalid.recordset.length) throw new HttpError(409, 'A session is placed in a room outside its assigned rooms')
  const r = await run(
    pool,
    'UPDATE semesters SET published_at = SYSDATETIME() WHERE id = @id; SELECT id, name, published_at FROM semesters WHERE id = @id',
    { id: [sql.Int, semesterId] },
  )
  res.json(toSemester(r.recordset[0]))
})

api.delete('/publish', async (req, res) => {
  const pool = await getPool()
  const semesterId = await pickSemesterId(pool, req.query.semesterId)
  const r = await run(
    pool,
    'UPDATE semesters SET published_at = NULL WHERE id = @id; SELECT id, name, published_at FROM semesters WHERE id = @id',
    { id: [sql.Int, semesterId] },
  )
  res.json(toSemester(r.recordset[0]))
})

api.get('/semesters', async (req, res) => {
  const r = await run(await getPool(), 'SELECT id, name FROM semesters ORDER BY id')
  res.json(r.recordset)
})

api.get('/availability/:code', async (req, res) => {
  const pool = await getPool()
  const doctorId = await findDoctorId(pool, str(req.params.code, 'code', { max: 50 }))
  const semesterId = await pickSemesterId(pool, req.query.semesterId)
  res.json(await readAvailability(pool, doctorId, semesterId))
})

api.put('/availability/:code', async (req, res) => {
  const body = req.body ?? {}
  const pool = await getPool()
  const doctorId = await findDoctorId(pool, str(req.params.code, 'code', { max: 50 }))
  const semesterId = await pickSemesterId(pool, body.semesterId)
  res.json(await saveAvailability(pool, doctorId, semesterId, body))
})
