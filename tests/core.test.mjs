import test from 'node:test'
import assert from 'node:assert/strict'
import * as c from '../core.js'

const blank = () => ({ start: '2027-01-01', scoreFrom: '2027-01-04', yearly: {}, goals: {}, habits: {}, tasks: {}, log: {}, bible: {}, prayer: {} })
const W = '2027-01-11'

test('weeks start Monday and quarters have the right ends', () => {
  assert.equal(c.weekStart('2027-01-10'), '2027-01-04')
  assert.equal(c.weekStart('2027-01-11'), '2027-01-11')
  assert.equal(c.weekStart('2027-03-16'), '2027-03-15')
  assert.deepEqual(c.quarterRange('2027-Q1'), ['2027-01-01', '2027-03-31'])
  assert.deepEqual(c.quarterRange('2027-Q4'), ['2027-10-01', '2027-12-31'])
  assert.equal(c.shiftQuarter('2027-Q4', 1), '2028-Q1')
  assert.equal(c.shiftQuarter('2027-Q1', -1), '2026-Q4')
})

test('6 of 7 salads scores 86, and water earns partial days', () => {
  const d = blank()
  d.habits.salad = { perDay: 1, start: '2027-01-01', order: 1 }
  c.weekDays(W).slice(0, 6).forEach(x => { d.log[x] = { salad: 1 } })
  assert.equal(c.weekScore(d, W), 86)
  d.habits = { water: { perDay: 3, start: '2027-01-01', order: 1 } }
  c.weekDays(W).forEach(x => { d.log[x] = { water: 2 } })
  assert.equal(c.weekScore(d, W), 67)
})

test('moved and dropped tasks count as missed', () => {
  const d = blank()
  d.tasks = { a: { week: W, done: W }, b: { week: W, movedTo: '2027-01-18' }, c: { week: W, dropped: true }, e: { week: W } }
  assert.equal(c.weekScore(d, W), 25)
})

test('no score before the first full week', () => {
  const d = blank()
  d.tasks = { a: { week: '2026-12-28', done: '2027-01-01' } }
  assert.equal(c.weekScore(d, '2026-12-28'), null)
})

test('one 3-workout week a month gets full credit, the second does not', () => {
  const d = blank()
  const h = { id: 'workout', perWeek: 4, flex: true, start: '2027-01-01', order: 1 }
  for (const w of ['2027-01-04', W]) c.weekDays(w).slice(0, 3).forEach(x => { d.log[x] = { workout: 1 } })
  assert.equal(c.habitWeek(d, h, '2027-01-04'), 1)
  assert.equal(c.habitWeek(d, h, W), 0.75)
})

test('sleep averages logged nights and scrolling is not scored', () => {
  const d = blank()
  d.habits = {
    sleep: { kind: 'avg', target: 8, start: '2027-01-01', order: 1 },
    scroll: { kind: 'avg', unscored: true, start: '2027-01-01', order: 2 },
  }
  d.log['2027-01-11'] = { sleep: 6, scroll: 200 }
  d.log['2027-01-12'] = { sleep: 8 }
  assert.equal(c.weekScore(d, W), 88)
})

test('count goals show pace and include finished tasks', () => {
  const d = blank()
  const g = { id: 'iv', quarter: '2027-Q1', type: 'count', target: 60, entries: { x: { date: '2027-01-05', n: 4 } } }
  d.tasks = { t: { week: W, goal: 'iv', adds: 1, done: '2027-01-11' }, u: { week: W, goal: 'iv', adds: 1 } }
  assert.deepEqual(c.progress(d, g, '2027-01-12').text, '5 of 60, behind by 3')
  assert.equal(c.progress(d, g, '2026-12-30').state, 'ok')
})

test('monthly goals reset each month', () => {
  const d = blank()
  const g = { id: 'b', quarter: '2027-Q1', type: 'monthly', target: 2, entries: { x: { date: '2027-01-05', n: 2 } } }
  assert.equal(c.progress(d, g, '2027-01-20').state, 'done')
  assert.equal(c.progress(d, g, '2027-02-01').text, '0 of 2 this month')
  assert.equal(c.progress(d, g, '2027-02-28').state, 'behind')
})

test('judged goals are never behind', () => {
  assert.equal(c.progress(blank(), { type: 'judge', quarter: '2027-Q1' }, '2027-03-31').text, 'Judge at end of Q1')
})

test('ops apply, undo cleanly, and do not revive deleted items', () => {
  const d = blank()
  const ops = [{ path: ['log', '2027-01-11', 'water'], value: 2 }]
  const undo = c.invert(d, ops)
  c.applyOps(d, ops)
  assert.equal(d.log['2027-01-11'].water, 2)
  c.applyOps(d, undo)
  assert.equal(d.log['2027-01-11'].water, undefined)
  c.applyOps(d, [{ path: ['tasks', 'gone', 'done'], value: '2027-01-11' }])
  assert.deepEqual(d.tasks, {})
})
