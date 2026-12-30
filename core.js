export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const parse = s => new Date(s + 'T12:00')
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d) }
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
export const isActive = (h, day) => h.start <= day && (!h.end || day <= h.end)
export const weekCount = (data, h, w) => weekDays(w).filter(d => logged(data, d, h.id) > 0).length

function shortWeekAllowed(data, h, w) {
  for (let p = addDays(w, -7); p.slice(0, 7) === w.slice(0, 7) && p >= data.scoreFrom; p = addDays(p, -7))
    if (weekCount(data, h, p) === h.perWeek - 1) return false
  return true
}

export function habitWeek(data, h, w) {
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
  return days.reduce((a, d) => a + Math.min(logged(data, d, h.id) / h.perDay, 1), 0) / days.length
}

export const list = o => Object.entries(o).map(([id, v]) => ({ id, ...v }))
export const habitsIn = (data, w) => list(data.habits)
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

export function goalCount(data, g, [from, to]) {
  const within = d => d >= from && d <= to
  if (g.source === 'bible') return Object.values(data.bible).filter(b => b.done && within(b.done)).length
  return Object.values(g.entries ?? {}).filter(e => within(e.date)).reduce((a, e) => a + e.n, 0) +
    Object.values(data.tasks).filter(t => t.goal === g.id && t.done && within(t.done)).reduce((a, t) => a + (t.adds ?? 0), 0)
}

export function progress(data, g, today) {
  const [qs, qe] = quarterRange(g.quarter)
  if (g.type === 'judge') return { state: g.verdict ? 'done' : 'ok', text: g.verdict ?? `Judge at end of ${g.quarter.slice(5)}` }
  if (g.type === 'once') {
    if (g.done) return { state: 'done', text: 'Done' }
    if (g.due && g.due < today) return { state: 'behind', text: 'Overdue' }
    return { state: 'ok', text: '' }
  }
  const at = today < qs ? qs : today > qe ? qe : today
  const [from, to] = g.type === 'monthly' ? monthRange(at) : [qs, g.due ?? qe]
  const n = goalCount(data, g, [from, g.type === 'monthly' ? to : qe])
  const share = today < from ? 0 : Math.min((daysBetween(from, today) + 1) / (daysBetween(from, to) + 1), 1)
  const short = Math.floor(g.target * share) - n
  const text = `${n} of ${g.target}${g.type === 'monthly' ? ' this month' : ''}`
  const state = n >= g.target ? 'done' : short > 0 ? 'behind' : 'ok'
  return { state, n, share, text: state === 'behind' ? `${text}, behind by ${short}` : text }
}

export function lastActive(data) {
  const days = Object.keys(data.log).filter(d => Object.keys(data.log[d]).length)
  for (const t of Object.values(data.tasks)) if (t.done) days.push(t.done)
  if (data.restarted) days.push(data.restarted)
  return days.sort().at(-1) ?? data.start
}
