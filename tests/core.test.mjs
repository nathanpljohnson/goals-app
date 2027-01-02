import test from 'node:test'
import assert from 'node:assert/strict'
import * as c from '../core.js'
import { BOOKS, TESTAMENTS } from '../bible.js'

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
  d.log['2027-01-11'] = { sleep: 6, scroll: 3.5 }
  d.log['2027-01-12'] = { sleep: 8 }
  assert.equal(c.weekScore(d, W), 88)
})

test('half-hour buttons stay within a day and clear below zero', () => {
  assert.equal(c.addHours(undefined, .5), .5)
  assert.equal(c.addHours(7.5, .5), 8)
  assert.equal(c.addHours(7.2, .5), 7.7)
  assert.equal(c.addHours(.25, -.5), 0)
  assert.equal(c.addHours(0, -.5), null)
  assert.equal(c.addHours(undefined, -.5), null)
  assert.equal(c.addHours(23.8, .5), 24)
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
  assert.equal(c.progress(d, g, '2027-01-20').state, 'ok')
  assert.equal(c.progress(d, g, '2027-02-01').text, '0 of 2 this month')
  assert.equal(c.progress(d, g, '2027-02-28').state, 'behind')
  assert.equal(c.progress(d, g, '2027-03-02').text, '0 of 2 this month, missed Feb')
  assert.deepEqual([c.progress(d, g, '2027-04-10').state, c.progress(d, g, '2027-04-10').text], ['behind', 'Hit 1 of 3 months'])
  g.entries = { a: { date: '2026-12-31', n: 2 }, b: { date: '2027-02-05', n: 2 }, c: { date: '2027-04-01', n: 2 } }
  assert.equal(c.progress(d, g, '2027-04-10').state, 'done')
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

test('the day ends at 5am', () => {
  assert.equal(c.dayOf('2027-01-21T00:30'), '2027-01-20')
  assert.equal(c.dayOf('2027-01-21T04:59'), '2027-01-20')
  assert.equal(c.dayOf('2027-01-21T05:00'), '2027-01-21')
  assert.equal(c.dayOf('2027-03-01T01:00'), '2027-02-28')
})

test('consistency dips after a miss instead of resetting', () => {
  const d = blank(), h = { id: 'x', start: '2027-01-01', perDay: 1 }, today = '2027-01-31'
  assert.equal(c.consistency(d, h, '2027-01-04'), null)
  for (let day = '2027-01-01'; day < today; day = c.addDays(day, 1)) d.log[day] = { x: 1 }
  assert.equal(c.consistency(d, h, today), 100)
  delete d.log['2027-01-30']
  const recent = c.consistency(d, h, today)
  assert.ok(recent > 90 && recent < 100)
  d.log['2027-01-30'] = { x: 1 }
  delete d.log['2027-01-05']
  assert.ok(c.consistency(d, h, today) > recent)
})

test('weekly consistency skips the partial first week and an unfinished current one', () => {
  const d = blank(), h = { id: 'w', start: '2027-01-01', perWeek: 1 }
  assert.equal(c.consistency(d, h, '2027-01-06'), null)
  d.log['2027-01-05'] = { w: 1 }
  assert.equal(c.consistency(d, h, '2027-01-06'), 100)
  assert.equal(c.consistency(d, h, '2027-01-13'), 100)
  assert.ok(c.consistency(d, h, '2027-01-19') < 60)
})

test('sleep is scored against its target on logged days only', () => {
  const d = blank(), h = { id: 's', start: '2027-01-01', kind: 'avg', target: 8 }
  d.log['2027-01-04'] = { s: 4 }
  assert.equal(c.consistency(d, h, '2027-01-06'), 50)
})

test('progress logged outside the quarter still counts', () => {
  const d = blank(), g = { id: 'a', quarter: '2027-Q2', type: 'count', target: 3, entries: { x: { date: '2027-03-20', n: 1 } } }
  d.tasks = { t: { week: '2027-03-29', goal: 'a', adds: 1, done: '2027-03-30' }, u: { week: '2027-06-28', goal: 'a', adds: 1, done: '2027-07-02' } }
  assert.equal(c.progress(d, g, '2027-03-31').n, 3)
  assert.equal(c.progress(d, g, '2027-07-05').state, 'done')
})

test('changing a habit target leaves earlier days alone', () => {
  const d = blank(), h = { id: 'x', title: 'Water', start: '2027-01-01', perDay: 3 }
  for (const day of [...c.weekDays('2027-01-04'), ...c.weekDays(W)]) d.log[day] = { x: 2 }
  d.habits.x = h
  const before = c.weekScore(d, '2027-01-04')
  h.rules = c.newRules(h, { perDay: 2 }, '2027-01-13')
  h.perDay = 2
  assert.equal(c.weekScore(d, '2027-01-04'), before)
  assert.equal(c.habitWeek(d, h, W).toFixed(3), ((2 * 2 / 3 + 5) / 7).toFixed(3))
  h.rules = c.newRules(h, { perWeek: 5 }, '2027-01-13')
  assert.equal(h.rules.length, 2)
  assert.equal(c.habitsIn(d, W)[0].perWeek, 5)
  assert.equal(c.habitsIn(d, '2027-01-04')[0].perDay, 3)
  assert.equal(c.asOf(c.asOf(h, '2027-01-05'), '2027-01-20').perWeek, 5)
})

test('moved and dropped goals are closed, not behind', () => {
  const g = { id: 'a', quarter: '2027-Q1', type: 'count', target: 60, entries: { x: { date: '2027-01-05', n: 10 } }, carriedTo: '2027-Q2' }
  assert.deepEqual([c.progress(blank(), g, '2027-03-30').state, c.progress(blank(), g, '2027-03-30').text], ['closed', '10 of 60, moved to Q2'])
  assert.equal(c.progress(blank(), { type: 'once', quarter: '2027-Q1', dropped: true }, '2027-03-30').text, 'Dropped')
})

test('two workouts on one day count as two', () => {
  const d = blank(), h = { id: 'w', start: '2027-01-01', perWeek: 4 }
  d.log = { [W]: { w: 2 }, '2027-01-13': { w: 1 } }
  assert.equal(c.weekCount(d, h, W), 3)
  assert.equal(c.habitWeek(d, h, W), .75)
})

test('the Bible list has 66 books and 1,189 chapters', () => {
  const sum = names => names.reduce((a, b) => a + BOOKS[b], 0)
  assert.deepEqual(TESTAMENTS.map(([, names]) => [names.length, sum(names)]), [[39, 929], [27, 260]])
})

test('reading the last chapter finishes the book, and undoing one reopens it', () => {
  const d = { ...blank(), bible: { '2027-01': { book: 'Ruth' } } }
  const hold = (n, day) => c.applyOps(d, c.markChapter(d, '2027-01', n, day))
  for (const n of [1, 2, 3]) hold(n, '2027-01-05')
  assert.equal(d.bible['2027-01'].done, undefined)
  hold(4, '2027-01-09')
  assert.equal(d.bible['2027-01'].done, '2027-01-09')
  const before = structuredClone(d), ops = c.markChapter(d, '2027-01', 2, '2027-01-10'), undo = c.invert(d, ops)
  c.applyOps(d, ops)
  assert.equal(d.bible['2027-01'].done, undefined)
  assert.deepEqual(Object.keys(c.chaptersRead(d, 'Ruth')), ['1', '3', '4'])
  assert.deepEqual(c.applyOps(d, undo), before)
})

test('switching books keeps chapters, and a book finished in an earlier month starts over', () => {
  const d = { ...blank(), bible: { '2027-01': { book: 'Jude' } } }
  const pick = (mo, book) => c.applyOps(d, c.pickBook(d, mo, book))
  c.applyOps(d, c.markChapter(d, '2027-01', 1, '2027-01-05'))
  pick('2027-01', 'Ruth')
  assert.equal(d.bible['2027-01'].done, undefined)
  c.applyOps(d, c.markChapter(d, '2027-01', 1, '2027-01-06'))
  pick('2027-01', 'Jude')
  assert.equal(d.bible['2027-01'].done, '2027-01-05')
  pick('2027-02', 'Ruth')
  assert.deepEqual(c.chaptersRead(d, 'Ruth'), { 1: '2027-01-06' })
  pick('2027-03', 'Jude')
  assert.deepEqual([c.chaptersRead(d, 'Jude'), d.bible['2027-03'], d.bible['2027-01'].done], [{}, { book: 'Jude' }, '2027-01-05'])
})

test('pages read count from the start page, and the next week carries on', () => {
  const d = blank(), W2 = '2027-01-18', put = (w, which, v) => { const ops = c.setPage(d, 'reading', w, which, v); if (typeof ops === 'string') return ops; c.applyOps(d, ops) }
  assert.equal(c.pageGoal({ title: 'Read 50 pages', perWeek: 1 }), 50)
  assert.equal(c.pageGoal({ title: 'Run', perWeek: 4 }), 0)
  assert.match(put(W, 'to', 50), /started on first/)
  put(W, 'from', 50)
  assert.match(put(W, 'to', 40), /before page 50/)
  put(W, 'to', 149)
  assert.equal(c.pagesIn(d, 'reading', W).n, 99)
  put(W, 'to', 150)
  assert.deepEqual(c.pagesIn(d, 'reading', W), { from: 50, to: 150, n: 100 })
  assert.deepEqual(c.pagesIn(d, 'reading', W2), { from: 150, to: null, n: 0 })
  put(W2, 'to', 180)
  assert.equal(c.pagesIn(d, 'reading', W2).n, 30)
  put(W, 'to', 160)
  assert.equal(c.pagesIn(d, 'reading', W2).n, 30)
})

test('a new book mid-week keeps the pages already read', () => {
  const d = blank()
  c.applyOps(d, [{ path: ['pages', 'reading', W], value: { from: 240, to: 300 } }])
  const ops = c.newBook(d, 'reading', W, 1), undo = c.invert(d, ops)
  c.applyOps(d, ops)
  assert.deepEqual(c.pagesIn(d, 'reading', W), { from: 1, to: null, n: 60 })
  c.applyOps(d, c.setPage(d, 'reading', W, 'to', 41))
  assert.equal(c.pagesIn(d, 'reading', W).n, 100)
  c.applyOps(d, undo)
  assert.equal(c.pagesIn(d, 'reading', W).n, 60)
})
