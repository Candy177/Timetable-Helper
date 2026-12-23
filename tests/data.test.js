import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSessions, groupSizes } from '../src/data.js'

test('group sizes distribute the remainder without losing students', () => {
  assert.deepEqual(groupSizes({ students: 110, groups: 4 }), [28, 28, 27, 27])
  assert.deepEqual(groupSizes({ students: 60, groups: 3 }), [20, 20, 20])
})

test('a course creates one lecture per week and one section per group', () => {
  const courses = [{ code: 'CS101', en: 'Computing', ar: 'الحوسبة', cohortId: 1,
    lectures: 1, sections: 1, staff: '—', assignmentMode: true }]
  const cohorts = [{ id: 1, students: 61, groups: 2 }]
  const sessions = buildSessions(courses, cohorts)
  assert.deepEqual(sessions.map((s) => s.id), ['CS101-L1', 'CS101-S1-G1', 'CS101-S1-G2'])
  assert.deepEqual(sessions.map((s) => s.students), [61, 31, 30])
})

test('courses without a matching cohort do not create sessions', () => {
  assert.deepEqual(buildSessions([{ code: 'X', cohortId: 99 }], []), [])
})
