// Compare the PDF supplement with current records. No database writes.
import { readFile } from 'node:fs/promises'
import { getPool } from '../server/db.js'

let pool
try {
  const file = await readFile(new URL('../database/Repair_Timetable_Assignments.sql', import.meta.url), 'utf8')
  const entries = [...file.matchAll(/INSERT INTO @links VALUES \(N'(PDF-[A-F0-9]+)', N'(L1|S1-G\d+)', N'(PDF-[A-F0-9]+)'\);/g)]
  if (!entries.length) throw new Error('No candidates found')
  const values = entries.map((m) => `('${m[1]}','${m[2]}','${m[3]}')`).join(',')
  pool = await getPool()
  const result = await pool.request().query(`
    WITH l AS (SELECT * FROM (VALUES ${values}) v(code,suffix,staff)),
    statuses AS (
      SELECT CASE WHEN c.code IS NULL OR d.id IS NULL THEN 'missing reference'
        WHEN s.doctor_id=d.id THEN 'same'
        WHEN s.doctor_id IS NOT NULL THEN 'different existing'
        WHEN h.id IS NULL OR (l.suffix='L1' AND c.lectures<1)
          OR (l.suffix<>'L1' AND (c.sections<1 OR TRY_CONVERT(int,SUBSTRING(l.suffix,5,10))>h.group_count))
          THEN 'not supported' ELSE 'can add' END AS status
      FROM l LEFT JOIN dbo.courses c ON c.code=l.code
      LEFT JOIN dbo.cohorts h ON h.id=c.cohort_id
      LEFT JOIN dbo.doctors d ON d.staff_code=l.staff
      LEFT JOIN dbo.course_session_staff s ON s.course_code=c.code AND s.session_id=c.code+'-'+l.suffix
    )
    SELECT status, COUNT(*) AS count FROM statuses GROUP BY status
  `)
  console.log(result.recordset)
  const unsupported = await pool.request().query(`
    WITH l AS (SELECT * FROM (VALUES ${values}) v(code,suffix,staff))
    SELECT c.code, c.name_en, c.year_level, c.department, l.suffix, c.lectures, c.sections,
           h.students, h.group_count
    FROM l JOIN dbo.courses c ON c.code=l.code
    LEFT JOIN dbo.cohorts h ON h.id=c.cohort_id
    WHERE h.id IS NULL OR (l.suffix='L1' AND c.lectures<1)
       OR (l.suffix<>'L1' AND (c.sections<1 OR TRY_CONVERT(int,SUBSTRING(l.suffix,5,10))>h.group_count))
  `)
  console.log('Unsupported PDF sessions:', unsupported.recordset)
  const data = await pool.request().query(`
    SELECT c.code,c.name_en,c.year_level,c.department,c.lectures,c.sections,h.group_count
    FROM dbo.courses c JOIN dbo.cohorts h ON h.id=c.cohort_id;
    SELECT course_code,session_id FROM dbo.course_session_staff;
  `)
  const assigned = new Set(data.recordsets[1].map((s) => s.course_code + '|' + s.session_id))
  const missing = []
  for (const c of data.recordsets[0]) {
    const suffixes = []
    for (let i = 1; i <= c.lectures; i++) suffixes.push('L' + i)
    for (let i = 1; i <= c.sections; i++)
      for (let g = 1; g <= c.group_count; g++) suffixes.push('S' + i + '-G' + g)
    const absent = suffixes.filter((s) => !assigned.has(c.code + '|' + c.code + '-' + s))
    if (absent.length) missing.push({ course: c.name_en, level: c.year_level, dept: c.department, sessions: absent })
  }
  console.log('Sessions without explicit assignments:', JSON.stringify(missing))
} catch (error) {
  console.error('Audit failed:', error.message)
  process.exitCode = 1
} finally {
  if (pool) await pool.close()
}
