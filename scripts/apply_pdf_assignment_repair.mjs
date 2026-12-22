// Apply the reviewed, non-overwriting PDF assignment supplement.
// Run from the project directory with --apply to authorize database writes.
import { readFile } from 'node:fs/promises'
import { getPool } from '../server/db.js'

if (!process.argv.includes('--apply')) {
  console.error('Pass --apply to write the assignment supplement.')
  process.exit(1)
}
let pool
try {
  const file = await readFile(new URL('../database/Repair_Timetable_Assignments.sql', import.meta.url), 'utf8')
  pool = await getPool()
  const result = await pool.request().query(file.replace(/^\uFEFF/, '').replace(/^GO\s*$/gm, ''))
  console.log('Assignment supplement completed.', result.rowsAffected)
} catch (error) {
  console.error('Assignment supplement failed:', error.message)
  process.exitCode = 1
} finally {
  if (pool) await pool.close()
}
