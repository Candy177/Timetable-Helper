import assert from 'node:assert/strict'
import { solve } from '../src/solver.js'

const schedule = { days: [0], periods: [{ start: '08:00', end: '09:00', kind: 'both' }, { start: '09:00', end: '10:00', kind: 'both' }] }
const sessions = [{ id: 'C-L1', code: 'C', cohortId: 1, kind: 'lecture', students: 10, staffCode: 'D1', staff: 'Doctor' }]
const rooms = [{ id: 1, capacity: 20, use: 'both' }]
const doctors = [{ id: 'D1', en: 'Doctor', max: 8 }]
const availability = { D1: ['UP'] }
for (const strategy of ['balanced', 'compact', 'days', 'faculty']) {
  const result = solve({ sessions, rooms, doctors, availability, schedule, strategy,
    placements: { 'C-L1': { day: 0, slot: 0, room: 1 } } })
  assert.equal(result.placements['C-L1']?.slot, 1, strategy + ' must move off unavailable periods')
}
const blocked = solve({ sessions, rooms, doctors, availability: { D1: ['UU'] }, schedule })
assert.equal(Object.keys(blocked.placements).length, 0)
console.log('Availability tests passed.')
