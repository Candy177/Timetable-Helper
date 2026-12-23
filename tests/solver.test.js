import test from 'node:test'
import assert from 'node:assert/strict'
import { clashes, fits, findProblems, solve } from '../src/solver.js'

const schedule = {
  days: [0],
  periods: [
    { start: '08:00', end: '09:00', kind: 'both' },
    { start: '09:00', end: '10:00', kind: 'both' },
  ],
}
const rooms = [{ id: 1, capacity: 30, use: 'both' }]
const doctors = [{ id: 'D1', en: 'Instructor', max: 8 }]
const lecture = { id: 'CS101-L1', code: 'CS101', cohortId: 1, kind: 'lecture',
  group: 0, students: 20, staffCode: 'D1', staff: 'Instructor' }

test('room suitability checks capacity, use and permitted rooms', () => {
  assert.equal(fits(rooms[0], lecture), true)
  assert.equal(fits({ id: 2, capacity: 10, use: 'both' }, lecture), false)
  assert.equal(fits({ id: 2, capacity: 30, use: 'section' }, lecture), false)
  assert.equal(fits(rooms[0], { ...lecture, roomIds: [2] }), false)
})

test('a lecture clashes with every group in the same cohort', () => {
  const a = { ...lecture, day: 0, slot: 0, room: 1 }
  const b = { ...a, id: 'CS101-S1-G1', kind: 'section', group: 1, room: 2, staffCode: 'D2' }
  assert.equal(clashes(a, b), true)
  assert.equal(clashes(a, { ...b, cohortId: 2 }), false)
})

test('all strategies move a saved session away from an unavailable slot', () => {
  for (const strategy of ['balanced', 'compact', 'days', 'faculty']) {
    const result = solve({ sessions: [lecture], rooms, doctors, schedule, strategy,
      availability: { D1: ['UP'] }, placements: { [lecture.id]: { day: 0, slot: 0, room: 1 } } })
    assert.equal(result.placements[lecture.id]?.slot, 1, strategy)
  }
})

test('a session stays unplaced when every period is unavailable', () => {
  const result = solve({ sessions: [lecture], rooms, doctors, schedule, availability: { D1: ['UU'] } })
  assert.deepEqual(result.placements, {})
  assert.equal(result.unplaced.length, 1)
  assert.equal(result.unplaced[0].reason, 'availability')
})

test('a session without a known instructor is left unplaced', () => {
  const result = solve({ sessions: [{ ...lecture, staffCode: null, staff: '—' }], rooms, doctors, schedule })
  assert.equal(result.unplaced.length, 1)
})

test('board review reports room and student clashes', () => {
  const a = { ...lecture, day: 0, slot: 0, room: 1 }
  const b = { ...a, id: 'CS102-L1', code: 'CS102', staffCode: 'D2' }
  const issues = findProblems([a, b], new Map(rooms.map((r) => [r.id, r])))
  assert.ok(issues.get(a.id).includes('clash'))
  assert.ok(issues.get(b.id).includes('clash'))
})
