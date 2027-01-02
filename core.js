import { BOOKS } from './bible.js'

export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parse = s => new Date(s + 'T12:00')
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d) }
// Late nights belong to the day they started in.
export const DAY_ENDS = 5
export const dayOf = now => { const d = new Date(now); if (d.getHours() < DAY_ENDS) d.setDate(d.getDate() - 1); return iso(d) }
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5)
export const weekStart = s => addDays(s, -((parse(s).getDay() + 6) % 7))
export const weekDays = w => [0, 1, 2, 3, 4, 5, 6].map(n => addDays(w, n))
export const quarterOf = s => `${s.slice(0, 4)}-Q${Math.ceil(+s.slice(5, 7) / 3)}`
export const shiftQuarter = (q, n) => {
  const i = +q.slice(0, 4) * 4 + +q.slice(6) - 1 + n
  return `${Math.floor(i / 4)}-Q${i % 4 + 1}`
}
export const quarterRange = q => {
  const y = +q.slice(0, 4), n = +q.slice(6)
  return [iso(new Date(y, n * 3 - 3, 1, 12)), iso(new Date(y, n * 3, 0, 12))]
}
export const monthRange = s => {
  const d = parse(s)
  return [s.slice(0, 7) + '-01', iso(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12))]
}

const COLLECTIONS = ['yearly', 'goals', 'habits', 'tasks']

// Edits inside an item another device deleted are skipped, so it doesn't come back half-empty.
export function applyOps(data, ops) {
  for (const { path, value } of ops) {
    if (COLLECTIONS.includes(path[0]) && path.length > 2 && !data[path[0]]?.[path[1]]) continue
    let at = data
    for (const k of path.slice(0, -1)) at = at[k] ??= {}
    const last = path[path.length - 1]
    if (value === null) delete at[last]
    else at[last] = structuredClone(value)
  }
  return data
}

export const invert = (data, ops) => ops.map(({ path }) => {
  let at = data
  for (const k of path) at = at?.[k]
  return { path, value: at === undefined ? null : structuredClone(at) }
}).reverse()

export const logged = (data, day, id) => data.log[day]?.[id] ?? 0
// Half-hour buttons for sleep and scrolling. Going below 0 clears the day, so it stays out of the average.
export const addHours = (v, by) => !v && by < 0 ? null : Math.min(Math.max(Math.round(((v ?? 0) + by) * 100) / 100, 0), 24)
export const isActive = (h, day) => h.start <= day && (!h.end || day <= h.end)
// Changing a habit's target adds a dated rule, so days before the change keep the target they had.
export const asOf = (h, day) => h.rules ? { ...h, ...(h.rules.findLast(r => r.from <= day) ?? h.rules[0]) } : h
export function newRules(h, next, today) {
  const pick = x => ({ perDay: x.perDay ?? null, perWeek: x.perWeek ?? null, target: x.target ?? null })
  return [...(h.rules ?? [{ from: h.start, ...pick(h) }]).filter(r => r.from < today), { from: today, ...pick(next) }]
}
export const weekCount = (data, h, w) => weekDays(w).reduce((a, d) => {
  const n = logged(data, d, h.id)
  return a + (asOf(h, d).perWeek ? n : Math.min(n, 1))
}, 0)

function shortWeekAllowed(data, h, w) {
  for (let p = addDays(w, -7); p.slice(0, 7) === w.slice(0, 7) && p >= data.scoreFrom; p = addDays(p, -7))
    if (weekCount(data, h, p) === asOf(h, addDays(p, 6)).perWeek - 1) return false
  return true
}

export function habitWeek(data, h, w) {
  h = asOf(h, addDays(w, 6))
  if (h.perWeek) {
    const n = weekCount(data, h, w)
    if (h.flex && n === h.perWeek - 1 && shortWeekAllowed(data, h, w)) return 1
    return Math.min(n / h.perWeek, 1)
  }
  const days = weekDays(w).filter(d => isActive(h, d))
  if (h.kind === 'avg') {
    const vals = days.map(d => data.log[d]?.[h.id]).filter(v => v != null)
    return vals.length ? Math.min(vals.reduce((a, b) => a + b, 0) / vals.length / h.target, 1) : 0
  }
  return days.reduce((a, d) => a + Math.min(logged(data, d, h.id) / (asOf(h, d).perDay ?? h.perDay), 1), 0) / days.length
}

// An average of every day so far (or week, for weekly habits) in which recent ones count more.
// Today and this week only count once they are complete.
export function consistency(data, h, today) {
  const first = h.start < data.scoreFrom ? data.scoreFrom : h.start
  const last = h.end && h.end < today ? h.end : today, xs = []
  if (h.perWeek) {
    for (let w = weekStart(addDays(first, 6)); w <= last; w = addDays(w, 7)) {
      const v = habitWeek(data, h, w)
      if (w !== weekStart(today) || v === 1) xs.push(v)
    }
  } else {
    for (let day = first; day <= last; day = addDays(day, 1)) {
      const v = data.log[day]?.[h.id], then = asOf(h, day), of = then.perDay ?? h.perDay
      if (h.kind === 'avg') { if (v != null) xs.push(Math.min(v / then.target, 1)) }
      else if (day !== today || v >= of) xs.push(Math.min((v ?? 0) / of, 1))
    }
  }
  if (!xs.length) return null
  const keep = .5 ** (1 / (h.perWeek ? 4 : 14))
  let sum = 0, weight = 0
  for (const x of xs) { sum = sum * keep + x; weight = weight * keep + 1 }
  return Math.round(sum / weight * 100)
}

export const list = o => Object.entries(o).map(([id, v]) => ({ id, ...v }))
export const habitsIn = (data, w, day = addDays(w, 6)) => list(data.habits).map(h => asOf(h, day))
  .filter(h => weekDays(w).some(d => isActive(h, d))).sort((a, b) => a.order - b.order)
export const tasksIn = (data, w) => list(data.tasks).filter(t => t.week === w).sort((a, b) => a.at - b.at)
export const isOpen = t => !t.done && !t.movedTo && !t.dropped

export function weekScore(data, w) {
  if (w < data.scoreFrom) return null
  const parts = [
    ...tasksIn(data, w).map(t => t.done ? 1 : 0),
    ...habitsIn(data, w).filter(h => !h.unscored).map(h => habitWeek(data, h, w)),
  ]
  return parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length * 100) : null
}

// Early or late progress still belongs to the goal, so it lands on the nearest day of its quarter.
export function countedOn(g, date) {
  const [from, to] = quarterRange(g.quarter)
  return date < from ? from : date > to ? to : date
}
export function goalCount(data, g, [from, to]) {
  const within = d => d >= from && d <= to
  if (g.source === 'bible') return Object.values(data.bible).filter(b => b.done && within(b.done)).length
  return Object.values(g.entries ?? {}).filter(e => within(countedOn(g, e.date))).reduce((a, e) => a + e.n, 0) +
    Object.values(data.tasks).filter(t => t.goal === g.id && t.done && within(countedOn(g, t.done))).reduce((a, t) => a + (t.adds ?? 0), 0)
}

// Chapters are kept per book, so a book that runs into the next month keeps its place.
export const chaptersRead = (data, book) => data.chapters?.[book] ?? {}
export function markChapter(data, month, n, date) {
  const { book } = data.bible[month], read = chaptersRead(data, book), count = Object.keys(read).length
  const ops = [{ path: ['chapters', book, n], value: read[n] ? null : date }]
  if (read[n] && count === BOOKS[book]) ops.push({ path: ['bible', month, 'done'], value: null })
  if (!read[n] && count === BOOKS[book] - 1) ops.push({ path: ['bible', month, 'done'], value: date })
  return ops
}
export function pickBook(data, month, book) {
  if (book === data.bible[month]?.book) return []
  const dates = Object.values(chaptersRead(data, book)).sort(), last = dates.length === BOOKS[book] ? dates.at(-1) : null
  const again = last && last < `${month}-01`
  return [{ path: ['bible', month, 'book'], value: book }, { path: ['bible', month, 'done'], value: again ? null : last }, ...(again ? [{ path: ['chapters', book], value: null }] : [])]
}

// A once-a-week habit named like "Read 50 pages" is tracked by page number. A new week starts from the last page of the one before.
export const pageGoal = h => h.perWeek === 1 ? +(/(\d+) pages/i.exec(h.title)?.[1] ?? 0) : 0
export function pagesIn(data, id, w) {
  const all = data.pages?.[id] ?? {}, now = all[w], last = all[Object.keys(all).filter(k => k < w && all[k].from != null).sort().at(-1)]
  const from = now?.from ?? last?.to ?? last?.from ?? null, to = now?.to ?? null
  return { from, to, n: (now?.before ?? 0) + (to == null ? 0 : to - from) }
}
export function setPage(data, id, w, which, v) {
  const { from, to } = pagesIn(data, id, w), op = (k, value) => ({ path: ['pages', id, w, k], value })
  if (v != null && !(v >= 0)) return 'Use a page number.'
  if (which === 'from') return [op('from', v), ...(to != null && (v == null || to < v) ? [op('to', null)] : [])]
  if (v == null) return [op('to', null)]
  if (from == null) return 'Enter the page you started on first.'
  return v < from ? `That’s before page ${from}, where you started.` : [op('from', from), op('to', v)]
}
export const newBook = (data, id, w, from) => [{ path: ['pages', id, w], value: { from, before: pagesIn(data, id, w).n } }]

export function goalMonths(data, g, today) {
  const y = g.quarter.slice(0, 4), first = +g.quarter.slice(6) * 3 - 3
  return [1, 2, 3].map(i => {
    const [from, to] = monthRange(`${y}-${String(first + i).padStart(2, '0')}-01`)
    return { from, n: goalCount(data, g, [from, to]), past: to < today }
  })
}

export function goalRange(g, today) {
  const [qs, qe] = quarterRange(g.quarter)
  return g.type === 'monthly' ? monthRange(today < qs ? qs : today > qe ? qe : today) : [qs, g.due ?? qe]
}

export function progress(data, g, today) {
  const p = measure(data, g, today)
  if (p.state === 'done' || !(g.carriedTo || g.dropped)) return p
  const why = g.carriedTo ? `Moved to ${g.carriedTo.slice(5)}` : 'Dropped'
  return { ...p, state: 'closed', text: g.target ? `${p.text.split(',')[0]}, ${why.toLowerCase().replace('to q', 'to Q')}` : why }
}

function measure(data, g, today) {
  if (g.type === 'judge') return { state: g.verdict ? 'done' : 'ok', text: g.verdict ?? `Judge at end of ${g.quarter.slice(5)}` }
  if (g.type === 'once') {
    if (g.done) return { state: 'done', text: 'Done' }
    if (g.due && g.due < today) return { state: 'behind', text: 'Overdue' }
    return { state: 'ok', text: '' }
  }
  const [from, to] = goalRange(g, today)
  const n = goalCount(data, g, [from, g.type === 'monthly' ? to : quarterRange(g.quarter)[1]])
  const share = today < from ? 0 : Math.min((daysBetween(from, today) + 1) / (daysBetween(from, to) + 1), 1)
  const short = Math.floor(g.target * share) - n
  const late = short > 0 ? `, behind by ${short}` : ''
  if (g.type !== 'monthly') return { state: n >= g.target ? 'done' : late ? 'behind' : 'ok', n, of: g.target, share, text: `${n} of ${g.target}${n >= g.target ? '' : late}` }
  const months = goalMonths(data, g, today), hit = months.filter(m => m.n >= g.target).length
  if (months[2].past) return { state: hit === 3 ? 'done' : 'behind', n: hit, of: 3, share: 1, over: true, text: `Hit ${hit} of 3 months` }
  const missed = months.filter(m => m.past && m.n < g.target).map(m => parse(m.from).toLocaleDateString('en-US', { month: 'short' })).join(' and ')
  return { state: hit === 3 ? 'done' : late ? 'behind' : 'ok', n, of: g.target, share, text: `${n} of ${g.target} this month${late}${missed && `, missed ${missed}`}` }
}

export function lastActive(data) {
  const days = Object.keys(data.log).filter(d => Object.keys(data.log[d]).length)
  for (const t of Object.values(data.tasks)) if (t.done) days.push(t.done)
  if (data.restarted) days.push(data.restarted)
  return days.sort().at(-1) ?? data.start
}
