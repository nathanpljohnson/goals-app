import * as c from './core.js'
import { icon, NAMES } from './icons.js'
import { store, change, sync, connect, hasKey, listen } from './store.js'

const HOLD_MS = 550
const app = document.getElementById('app')
const dialog = document.getElementById('dialog')
const nav = document.getElementById('nav')
const dock = document.getElementById('dock')
const bar = document.getElementById('bar')
const cheerEl = document.getElementById('cheer')
const toastEl = document.getElementById('toast')
const forced = location.hostname === 'localhost' && new URLSearchParams(location.search).get('today')
const today = () => forced || c.iso(new Date())
const wide = () => innerWidth >= 960

const at = { view: wide() ? 'week' : 'today', day: today(), week: null, quarter: null, goal: null, scroll: 0, now: today() }
const d = () => store.data
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`)
const uid = () => crypto.randomUUID().slice(0, 8)
const fmt = (s, o) => c.parse(s).toLocaleDateString('en-US', o)
const short = s => fmt(s, { month: 'short', day: 'numeric' })
const span = w => { const end = c.addDays(w, 6); return `${short(w)} – ${w.slice(5, 7) === end.slice(5, 7) ? +end.slice(8) : short(end)}` }
const isSunday = () => c.parse(today()).getDay() === 0
const floorDay = () => today() < d().start ? d().start : today()
const planWeek = () => c.weekStart(c.addDays(floorDay(), isSunday() ? 1 : 0))
const goalsIn = q => c.list(d().goals).filter(g => g.quarter === q).sort((a, b) => a.order - b.order)
const AREAS = ['Work', 'Personal', 'Money', 'Spiritual']
const AREA_LOOK = { Work: ['briefcase', 'blue'], Personal: ['heart-pulse', 'green'], Money: ['wallet', 'orange'], Spiritual: ['church', 'indigo'] }
const HABIT_LOOK = {
  creatine: ['zap', 'orange'], salad: ['salad', 'green'], protein: ['milk', 'purple'], water: ['droplet', 'cyan'], workout: ['dumbbell', 'red'],
  bible: ['book-open', 'indigo'], prayer: ['hand-heart', 'pink'], journal: ['pen-line', 'teal'], reading: ['library-big', 'blue'], sleep: ['moon', 'indigo'], scroll: ['smartphone', 'red'],
}
const PALETTE = ['green', 'cyan', 'orange', 'pink', 'indigo', 'teal', 'red', 'blue', 'purple']
const look = h => {
  const [name, color] = HABIT_LOOK[h.id] ?? ['star', PALETTE[h.order % PALETTE.length]]
  return { name: h.icon ?? name, color: `--c:var(--${color})` }
}
const saved = (k, d) => JSON.parse(localStorage.getItem(k) ?? JSON.stringify(d))
const unfolded = new Set(saved('goals.open', []))
const areaColor = a => `--c:var(--${AREA_LOOK[a]?.[1] ?? 'green'})`

/* Pieces */

const chev = dir => `<svg class="chev" viewBox="0 0 11 18" aria-hidden="true"><path d="${dir < 0 ? 'M9 2 2 9l7 7' : 'm2 2 7 7-7 7'}"/></svg>`
const CHECK = '<svg class="icon check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.6 4.6 4.6L19 7.4"/></svg>'
// Arcs are drawn by sliding a dash into view, which is what lets a hold trace the line.
function ring(n, of, size, r, width, back = 0) {
  const segs = of > 1 && of <= 6 ? of : 1, gap = segs > 1 ? 9 : 0, len = 100 / segs - gap, mid = size / 2
  const shape = `cx="${mid}" cy="${mid}" r="${r}" pathLength="100" stroke-width="${width}"`
  return Array.from({ length: segs }, (_, i) => {
    const left = k => segs > 1 ? (i < k ? 0 : len) : len * (1 - Math.min(k / of, 1))
    const turn = `transform="rotate(${-90 + 360 / segs * i + gap * 1.8} ${mid} ${mid})"`
    return `<circle class="track" ${shape} ${turn} stroke-dasharray="${len} ${100 - len}"/><circle class="arc${left(n) === len ? ' none' : ''}" ${shape} ${turn} data-len="${len}" data-now="${left(n)}" data-next="${left(n + 1)}" data-back="${left(back)}" style="stroke-dasharray:${len} 100;stroke-dashoffset:${left(n)}"/>`
  }).join('')
}
const disc = (n, of) => {
  const full = n >= of, num = !full && of > 1 ? `<text x="15" y="15.5">${n || ''}</text>` : ''
  return `<svg class="disc${full ? ' full' : ''}" viewBox="0 0 30 30" aria-hidden="true"><circle class="base" cx="15" cy="15" r="15"/>${ring(n, of, 30, 11.6, 2.6)}${num}<path class="mark" d="m9.6 15.4 3.7 3.7 7.2-7.8"/></svg>`
}
const row = ({ act, open, n, of, name, sub, meta, late, off, color, clears = n >= of, attrs = '', after = '' }) => `<li class="row${off ? ' off' : ''}${act ? '' : ' fixed'}"${color ? ` style="${color}"` : ''}${clears ? ' data-clears' : ''} ${attrs}>
  ${act ? `<input type="checkbox" switch class="press" data-act="${act}" ${open ? `data-open="${open}"` : ''} ${n >= of ? 'checked' : ''} aria-label="${esc(name)}${of > 1 ? `, ${n} of ${of}` : ''}">` : ''}
  <div class="body">${of ? disc(n, of) : ''}<span class="name">${esc(name)}${sub ? `<small>${sub}</small>` : ''}</span>${meta ? `<span class="meta${late ? ' late' : ''}">${esc(meta)}</span>` : ''}</div>
  ${open ? `<button class="more${act ? '' : ' all'}" data-open="${open}" aria-label="Open ${esc(name)}">${chev(1)}</button>` : ''}${after}</li>`
const group = (title, rows, extra = '') => `<section><h2>${title}${extra}</h2><ul class="list">${rows}</ul></section>`
const status = () => `<span id="status" data-s="${store.status}">${STATUS[store.status]}</span>`
const themeButton = () => {
  const dark = document.documentElement.dataset.theme === 'dark'
  return `<button class="glass round" data-do="theme" aria-label="${dark ? 'Light mode' : 'Dark mode'}">${icon(dark ? 'sun' : 'moon')}</button>`
}
const heading = (title, sub, step) => `<header><h1>${title}<span class="sub">${sub}${status()}</span></h1>${themeButton()}
  ${step ? `<span class="glass steps"><button data-go="${step}:-1" aria-label="Previous ${step}">${chev(-1)}</button><button data-go="${step}:1" aria-label="Next ${step}">${chev(1)}</button></span>` : ''}</header>`

/* Today */

const editable = day => day <= today() && c.daysBetween(day, today()) <= 7

const press = (act, on, label) => `<input type="checkbox" switch class="press" data-act="${act}" ${on ? 'checked' : ''} aria-label="${label}">`
function habitTile(h) {
  const n = c.logged(d(), at.day, h.id), of = h.perDay, full = n >= of, { name, color } = look(h)
  return `<li class="tile" style="${color}"${full ? ' data-clears' : ''}>${editable(at.day) ? press(`habit:${h.id}`, full, `${esc(h.title)}${of > 1 ? `, ${n} of ${of}` : ''}`) : ''}
    <div class="body"><span class="orb${full ? ' full' : ''}"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(n, of, 84, 35, 5)}</svg>${full ? CHECK : icon(name)}</span><span class="label">${esc(h.title)}${of > 1 ? `<small>${n} of ${of}</small>` : ''}</span></div></li>`
}
function weeklyCard(h) {
  const n = c.weekCount(d(), h, c.weekStart(at.day)), of = h.perWeek, full = n >= of, { name, color } = look(h)
  const on = of === 1 ? full : c.logged(d(), at.day, h.id) > 0
  const sub = of === 1 ? (full ? 'Done' : 'Once') : `${n} of ${of}${on ? ', done today' : ''}`
  return `<li class="tile card glass" style="${color}"${on ? ' data-clears' : ''}>${editable(at.day) ? press(`habit:${h.id}`, on, `${esc(h.title)}, ${n} of ${of} this week`) : ''}
    <div class="body"><span class="orb${full ? ' full' : ''}"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(n, of, 84, 35, 6.5, of === 1 ? 0 : n - 1)}</svg>${on || full ? CHECK : icon(name)}</span><span class="label">${esc(h.title)}<small>${sub}</small></span></div></li>`
}

const daily = day => c.habitsIn(d(), c.weekStart(day)).filter(h => h.perDay && c.isActive(h, day))
const dayShare = day => {
  const hs = daily(day)
  return hs.length ? hs.reduce((a, h) => a + Math.min(c.logged(d(), day, h.id) / h.perDay, 1), 0) / hs.length : 0
}

function weekStrip(day) {
  return `<div class="strip">${c.weekDays(c.weekStart(day)).map(x => `<button data-day="${x}" class="${x > today() ? 'later' : ''}" ${x === day ? 'aria-current="date"' : ''} aria-label="${fmt(x, { weekday: 'long', month: 'long', day: 'numeric' })}"><small>${fmt(x, { weekday: 'narrow' })}</small><span><svg viewBox="0 0 38 38" aria-hidden="true">${ring(dayShare(x), 1, 38, 16.5, 3)}</svg>${+x.slice(8)}</span></button>`).join('')}</div>`
}

function rings(day) {
  const wk = c.weekStart(day), hs = daily(day)
  const tasks = c.tasksIn(d(), wk).filter(t => !t.movedTo && !t.dropped)
  const paced = goalsIn(weekQuarter(wk)).filter(g => g.target || g.due)
  const good = paced.filter(g => c.progress(d(), g, today()).state !== 'behind').length
  const parts = [
    ['Habits', hs.filter(h => c.logged(d(), day, h.id) >= h.perDay).length, hs.length, dayShare(day), 'red', 'today'],
    ['Tasks', tasks.filter(t => t.done).length, tasks.length, null, 'green', 'this week'],
    ['Goals', good, paced.length, null, 'cyan', 'on pace'],
  ]
  return `<section class="glass hero"><svg viewBox="0 0 132 132" role="img" aria-label="${parts.map(([t, n, of, , , w]) => `${t}: ${n} of ${of} ${w}`).join('. ')}">${parts.map(([t, n, of, share, color], i) => {
    const r = 58 - i * 16.5, left = 100 - 100 * (share ?? (of ? n / of : 0))
    return `<g style="--c:var(--${color})"><circle class="track" cx="66" cy="66" r="${r}" stroke-width="13.5"/><circle class="arc" data-ring="${t}" data-to="${left}" cx="66" cy="66" r="${r}" pathLength="100" stroke-width="13.5" transform="rotate(-90 66 66)" style="stroke-dasharray:100 100;stroke-dashoffset:${left}"/></g>`
  }).join('')}</svg><dl>${parts.map(([t, n, of, , color, w]) => `<div style="--c:var(--${color})"><dt>${t}</dt><dd>${n}<i>/${of}</i> <small>${w}</small></dd></div>`).join('')}</dl></section>`
}

const weekAfter = t => c.addDays([t.week, c.weekStart(floorDay())].sort()[1], 7)
function taskRow(t) {
  const g = d().goals[t.goal]
  const state = t.movedTo ? `Moved to ${short(t.movedTo)}` : t.dropped ? 'Dropped' : ''
  const sub = [g && esc(g.title), t.adds > 0 && !t.done && `adds ${t.adds}`].filter(Boolean).join(', ')
  return row({ color: areaColor(g?.area), act: !state && `task:${t.id}`, open: `task:${t.id}`, ...(c.isOpen(t) ? { attrs: 'data-swipe', after: `<span class="swipe"><button data-do="carry:${t.id}:${weekAfter(t)}">Next week</button><button data-do="drop:${t.id}">Drop</button></span>` } : {}), n: t.done ? 1 : 0, of: state ? 0 : 1, name: t.title, sub, off: !!state, meta: state || (t.day && fmt(t.day, { weekday: 'short' })) })
}

function todayView() {
  const day = at.day, wk = c.weekStart(day)
  const title = day === today() ? 'Today' : fmt(day, { weekday: 'long' })
  let out = heading(title, fmt(day, { weekday: day === today() ? 'long' : undefined, month: 'long', day: 'numeric' }))
  out += weekStrip(day)
  if (day < d().start) return out + `<div class="panel"><strong>Your plan starts ${fmt(d().start, { weekday: 'long', month: 'long', day: 'numeric' })}</strong><p>Until then, look over Q1 and line up tasks for the first week.</p><button class="btn main" data-view="quarter">Look over Q1</button></div>`
  if (day === today() && day >= d().scoreFrom && c.daysBetween(c.lastActive(d()), day) >= 7)
    return out + `<div class="panel"><strong>Pick up from today</strong><p>Nothing from the time away is waiting for you. Unfinished tasks from past weeks get dropped, and your goals stay as they are.</p><button class="btn main" data-do="restart">Start fresh</button></div>`

  const habits = c.habitsIn(d(), wk).filter(h => c.isActive(h, day))
  const tap = habits.filter(h => h.kind !== 'avg'), typed = habits.filter(h => h.kind === 'avg')
  out += '<div class="slide">' + rings(day)
  if (day === today() && isSunday()) out += `<section><button class="btn main" data-do="plan">Plan next week</button></section>`
  const weekly = tap.filter(h => h.perWeek)
  out += `<section><h2>Habits${saved('goals.holds', 0) < 5 ? '<span>Hold to check off</span>' : ''}</h2><ul class="tiles">${tap.filter(h => h.perDay).map(habitTile).join('')}</ul></section>`
  if (weekly.length) out += `<section><h2>Weekly habits</h2><ul class="pair">${weekly.map(weeklyCard).join('')}</ul></section>`
  out += `<section class="pair">${typed.map(h => `<label class="glass widget" style="${look(h).color}"><span>${icon(look(h).name)}${esc(h.title)}</span><span class="entry"><input id="log-${h.id}" data-log="${h.id}" type="number" inputmode="decimal" min="0" step="any" placeholder="–" value="${d().log[day]?.[h.id] ?? ''}" ${editable(day) ? '' : 'disabled'}>${esc(h.unit)}</span></label>`).join('')}</section>`
  const tasks = c.tasksIn(d(), wk).filter(t => !t.movedTo && !t.dropped)
  const mine = tasks.filter(t => t.day === day), rest = tasks.filter(t => t.day !== day)
  if (mine.length) out += group('Planned for this day', mine.map(taskRow).join(''))
  out += group('This week', rest.map(taskRow).join('') || (mine.length ? '<li class="empty">Everything else is planned for this day.</li>' : '<li class="empty">No tasks yet.</li>'), '<button data-view="week">Open week</button>')
  const prayers = (d().prayer[wk] ?? []).filter(Boolean)
  out += group('Praying for', prayers.map(p => `<li class="row plain"><div class="body"><span class="name">${esc(p)}</span></div></li>`).join('') || '<li class="empty">Pick 5 things for this week.</li>', `<button data-open="prayer:${wk}">Edit</button>`)
  const mo = day.slice(0, 7), book = d().bible[mo]
  out += group('Bible book this month', book?.book ? row({ color: areaColor('Spiritual'), act: `bible:${mo}`, open: `bible:${mo}`, n: book.done ? 1 : 0, of: 1, name: book.book, meta: book.done ? 'Finished' : '' }) : `<li class="empty">None chosen for ${fmt(day, { month: 'long' })}.</li>`, book?.book ? '' : `<button data-open="bible:${mo}">Choose</button>`)
  return out + '</div>'
}

/* Week */

function habitGrid(w) {
  const days = c.weekDays(w)
  const head = days.map(x => `<th class="${x === today() ? 'is-today' : ''}"><button data-day="${x}" aria-label="Open ${fmt(x, { weekday: 'long', month: 'long', day: 'numeric' })}">${fmt(x, { weekday: 'narrow' })}</button></th>`).join('')
  const rows = c.habitsIn(d(), w).map(h => {
    const cells = days.map(x => {
      if (!c.isActive(h, x)) return '<td><span class="cell na"></span></td>'
      const v = d().log[x]?.[h.id]
      if (h.kind === 'avg') return `<td class="val">${v ?? '·'}</td>`
      const of = h.perDay ?? 1
      return `<td><span class="cell ${v >= of ? 'yes' : v ? 'part' : ''}" role="img" aria-label="${v ?? 0} of ${of}"></span></td>`
    }).join('')
    let sum
    if (h.kind === 'avg') {
      const vals = days.map(x => d().log[x]?.[h.id]).filter(v => v != null)
      sum = vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : ''
    } else sum = h.perWeek ? `${c.weekCount(d(), h, w)}/${h.perWeek}` : `${days.filter(x => c.logged(d(), x, h.id) >= h.perDay).length}/${days.filter(x => c.isActive(h, x)).length}`
    return `<tr style="${look(h).color}"><th scope="row"><button data-open="habit:${h.id}">${icon(look(h).name)}${esc(h.title)}</button></th>${cells}<td>${sum}</td></tr>`
  }).join('')
  return `<section><h2>Habits<button data-open="habit:new">Add</button></h2><div class="list"><table class="grid"><thead><tr><th></th>${head}<th></th></tr></thead><tbody>${rows}</tbody></table></div></section>`
}

const goalOptions = (q, chosen) => AREAS.map(a => {
  const opts = goalsIn(q).filter(g => g.area === a).map(g => `<option value="${g.id}" ${g.id === chosen ? 'selected' : ''}>${esc(g.title)}</option>`).join('')
  return opts && `<optgroup label="${a}">${opts}</optgroup>`
}).join('')
// A week that straddles two quarters belongs to the one its Thursday falls in.
const weekQuarter = w => c.quarterOf(c.addDays(w, 3))

function weekView() {
  const w = at.week, q = weekQuarter(w)
  const tasks = c.tasksIn(d(), w), live = tasks.filter(t => !t.movedTo && !t.dropped)
  const score = w < c.weekStart(today()) ? c.weekScore(d(), w) : null
  const lastScore = c.weekScore(d(), c.addDays(w, -7))
  const sub = score != null ? `Score ${score}%` : w <= c.weekStart(today()) && lastScore != null ? `Last week ${lastScore}%` : w === c.weekStart(today()) ? 'This week' : 'Upcoming'
  let out = heading(span(w), sub, 'week')

  if (w === planWeek()) {
    const left = c.list(d().tasks).filter(t => t.week < w && c.isOpen(t)).sort((a, b) => a.at - b.at)
    if (left.length) out += group('Unfinished', left.map(t => `<li class="row plain"><div class="body"><span class="name">${esc(t.title)}${t.carries ? `<small>Moved ${t.carries === 1 ? 'once' : `${t.carries} times`} already</small>` : ''}</span><span class="acts"><button data-do="carry:${t.id}:${w}">Carry</button><button data-open="later:${t.id}">Later</button><button data-do="drop:${t.id}">Drop</button></span></div></li>`).join(''))
  }
  out += group('Tasks', tasks.map(taskRow).join('') || `<li class="empty">${w >= c.weekStart(today()) ? 'No tasks yet. Tap + to add one.' : 'No tasks this week.'}</li>`, live.length ? `<span>${live.filter(t => t.done).length} of ${live.length}</span>` : '')
  if (w === planWeek()) {
    const behind = goalsIn(q).map(g => [g, c.progress(d(), g, today())]).filter(([, p]) => p.state === 'behind')
    if (behind.length) out += group('Behind pace', behind.map(([g, p]) => `<li class="row plain"><div class="body"><span class="name">${esc(g.title)}<small class="late">${p.text}</small></span><span class="acts"><button data-open="newtask:${g.id}">Add task</button></span></div></li>`).join(''))
  }
  out += habitGrid(w)
  const tracked = goalsIn(q).filter(g => g.target)
  return `<div class="split"><div>${out}</div><aside class="side">${group(`${q.slice(5)} progress`, tracked.map(goalRow).join('') || '<li class="empty">No number goals this quarter.</li>', '<button data-view="quarter">All goals</button>')}</aside></div>`
}

/* Quarter and year */

function goalRow(g) {
  const p = c.progress(d(), g, today())
  const line = g.target ? `<span class="track-line" style="display:block"><b style="width:${Math.min(p.n / g.target, 1) * 100}%"></b>${p.state !== 'done' && p.share ? `<i style="left:${p.share * 100}%"></i>` : ''}</span>` : ''
  const due = g.type === 'once' && g.due && !g.done ? `Due ${short(g.due)}` : ''
  const sub = [g.target ? `<span class="${p.state === 'behind' ? 'late' : ''}">${p.text}</span>` : '', g.type === 'judge' ? p.text : '', !g.yearly ? 'No yearly goal' : ''].filter(Boolean).join(', ') + line
  const act = g.type !== 'judge' && g.source !== 'bible' && `goal:${g.id}`
  return row({ color: areaColor(g.area), act, open: `goal:${g.id}`, n: g.target ? p.n : p.state === 'done' ? 1 : 0, of: g.target ?? 1, name: g.title, clears: !g.target && !!g.done, sub, meta: g.target ? '' : p.state === 'behind' ? p.text : due, late: p.state === 'behind' })
}

const chip = a => `<i class="chip" style="${areaColor(a)}">${icon(AREA_LOOK[a][0])}</i>${a}`
function quarterView() {
  const q = at.quarter, [a, b] = c.quarterRange(q), len = c.daysBetween(a, b) + 1
  const n = c.daysBetween(a, today()) + 1
  const when = n < 1 ? `Starts in ${1 - n} ${n === 0 ? 'day' : 'days'}` : n > len ? 'Finished' : `Day ${n} of ${len}`
  const all = goalsIn(q).map(g => ({ g, state: c.progress(d(), g, today()).state }))
  const rows = xs => xs.map(x => goalRow(x.g)).join('')
  const behind = all.filter(x => x.state === 'behind')
  return heading(`${q.slice(5)} ${q.slice(0, 4)}`, when, 'quarter') + (behind.length ? group('Behind pace', rows(behind)) : '') + AREAS.map(area => {
    const mine = all.filter(x => x.g.area === area), done = mine.filter(x => x.state === 'done'), left = mine.filter(x => x.state === 'ok')
    const late = mine.length - done.length - left.length, open = unfolded.has(area), doneKey = `${area}-done`, showDone = unfolded.has(doneKey)
    return `<section><div class="list" style="${areaColor(area)}"><button class="fold" data-do="fold:${area}" aria-expanded="${open}"><span class="orb"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(mine.length ? done.length / mine.length : 0, 1, 84, 37, 7)}</svg>${icon(AREA_LOOK[area][0])}</span>
      <span class="name">${area}<small>${mine.length ? `${done.length} of ${mine.length} done` : 'No goals yet'}${late ? `, ${late} behind` : ''}</small></span>${chev(1)}</button>${open ? `<ul>${rows(left)}</ul>
      ${done.length ? `<button class="fold small" data-do="fold:${doneKey}" aria-expanded="${showDone}"><span class="name">${done.length} finished</span>${chev(1)}</button>${showDone ? `<ul>${rows(done)}</ul>` : ''}` : ''}<button class="fold small add" data-open="editgoal:new:${area}">Add goal</button>` : ''}</div></section>`
  }).join('')
}

function goalHistory(g) {
  const items = g.source === 'bible'
    ? Object.values(d().bible).filter(b => b.done && c.quarterOf(b.done) === g.quarter).map(b => ({ date: b.done, text: b.book, n: 1 }))
    : [...Object.values(g.entries ?? {}).map(e => ({ ...e, text: 'Added' })), ...c.list(d().tasks).filter(t => t.goal === g.id && t.done).map(t => ({ date: t.done, text: t.title, n: t.adds ?? 0 }))]
  return items.sort((a, b) => a.date < b.date ? 1 : -1)
}

function goalView() {
  const g = { id: at.goal, ...d().goals[at.goal] }, p = c.progress(d(), g, today()), id = g.id
  const [qs, qe] = c.quarterRange(g.quarter), end = g.type === 'monthly' ? c.monthRange(today() < qs ? qs : today() > qe ? qe : today())[1] : g.due ?? qe
  const left = Math.max(c.daysBetween(today(), end), 0), days = `${left} ${left === 1 ? 'day' : 'days'} left`
  const can = g.type !== 'judge' && g.source !== 'bible'
  let dial, state, stats = ''
  if (g.target) {
    const pace = Math.floor(g.target * p.share), gap = p.n - pace, more = Math.max(g.target - p.n, 0)
    state = p.state === 'done' ? 'Goal reached' : gap < 0 ? `Behind by ${-gap}` : gap ? `Ahead by ${gap}` : 'On pace'
    dial = `${ring(p.n, g.target, 220, 94, 17)}${g.target > 6 && p.share && p.state !== 'done' ? `<line class="pace" x1="110" y1="5" x2="110" y2="27" transform="rotate(${p.share * 360} 110 110)"/>` : ''}</svg><span class="count">${p.n}<small>of ${g.target}${g.type === 'monthly' ? ' this month' : ''}</small></span>`
    if (more) stats = [[pace, 'Pace for today'], [more, 'Left to go'], [Math.ceil(more / Math.max(left / 7, 1)), 'A week to finish']].map(([n, t]) => `<div class="glass"><b>${n}</b>${t}</div>`).join('')
  } else {
    const done = p.state === 'done'
    state = g.type === 'judge' ? g.verdict ?? 'Judged at the end of the quarter' : done ? `Done ${short(g.done)}` : p.state === 'behind' ? `Overdue since ${short(g.due)}` : g.due ? `Due ${short(g.due)}` : 'Not done yet'
    dial = `${ring(done ? 1 : 0, 1, 220, 94, 17)}</svg><span class="count">${done ? CHECK : icon(AREA_LOOK[g.area][0])}</span>`
  }
  const tasks = c.list(d().tasks).filter(t => t.goal === id && c.isOpen(t)).sort((a, b) => a.week < b.week ? -1 : 1)
  const past = goalHistory(g), recent = past.slice(0, 10)
  const versions = (g.history ?? []).slice().reverse().map(h => `<li>Until ${short(h.date)}: ${esc(h.title)}${h.target ? `, target ${h.target}` : ''}${h.due ? `, due ${short(h.due)}` : ''}${h.reason ? `. ${esc(h.reason)}` : ''}</li>`).join('')
  const yearly = d().yearly[g.yearly]
  return `<div class="goalpage" style="${areaColor(g.area)}"><header><h1>${esc(g.title)}<span class="sub">${g.quarter.slice(5)} ${g.area}${p.state === 'done' ? '' : `, ${days}`}</span></h1></header>
    <div class="tile hold"${!g.target && g.done ? ' data-clears' : ''}>${can ? press(`goal:${id}`, p.state === 'done', esc(g.title)) : ''}<div class="body"><span class="dial"><svg viewBox="0 0 220 220" aria-hidden="true">${dial}</span></div></div>
    <p class="state${p.state === 'behind' ? ' late' : ''}">${state}${can && p.state !== 'done' ? `<small>${g.target ? 'Hold the ring to add 1' : 'Hold the ring when it’s done'}</small>` : g.source === 'bible' ? '<small>Counts each Bible book you finish</small>' : ''}</p>
    ${g.type === 'judge' ? `<section><div class="rate">${['Met', 'Partly', 'Missed'].map(x => `<button data-do="verdict:${id}:${x}" aria-pressed="${g.verdict === x}">${x}</button>`).join('')}</div></section>` : ''}
    ${stats ? `<section class="stats">${stats}</section>` : ''}
    ${yearly ? `<section><h2>Part of</h2><div class="list empty">${esc(yearly.title)}</div></section>` : ''}
    ${g.note ? `<section><h2>Notes</h2><div class="list empty pre">${esc(g.note)}</div></section>` : ''}
    ${group('Tasks', tasks.map(taskRow).join('') || '<li class="empty">No open tasks for this goal.</li>', `<button data-open="newtask:${id}">Add</button>`)}
    ${past.length ? group('History', recent.map(x => `<li class="row plain"><div class="body"><span class="name">${esc(x.text)}<small>${fmt(x.date, { weekday: 'short', month: 'short', day: 'numeric' })}</small></span>${x.n ? `<span class="meta">+${x.n}</span>` : ''}</div></li>`).join('') + (past.length > 10 ? `<li class="empty">And ${past.length - 10} earlier</li>` : ''), Object.keys(g.entries ?? {}).length ? `<button data-do="less:${id}">Take 1 off</button>` : '') : ''}
    ${versions ? `<section><h2>Earlier versions</h2><ul class="list empty">${versions}</ul></section>` : ''}</div>`
}

const RATINGS = ['On track', 'Drifting', 'Off']
function yearView() {
  const q = c.quarterOf(floorDay()), y = q.slice(0, 4)
  return heading(y, 'Rate each goal once a quarter') + AREAS.map(area => {
    const ys = c.list(d().yearly).filter(g => g.area === area).sort((a, b) => a.order - b.order)
    return `<section><h2>${chip(area)}<button data-open="year:new:${area}">Add</button></h2><div class="list">${ys.map(g => {
      const linked = goalsIn(q).filter(x => x.yearly === g.id)
      const done = linked.filter(x => c.progress(d(), x, today()).state === 'done').length
      const past = Object.entries(g.ratings ?? {}).filter(([k]) => k !== q).sort().map(([k, v]) => `${k.slice(5)} ${v.toLowerCase()}`).join(', ')
      return `<div class="goal"><div class="head"><span class="name">${esc(g.title)}</span><button class="more" data-open="year:${g.id}" aria-label="Edit ${esc(g.title)}">${chev(1)}</button></div>
        <small class="meta">${linked.length ? `${done} of ${linked.length} ${q.slice(5)} goals done` : `No ${q.slice(5)} goals linked`}${past ? `. ${past}` : ''}</small>
        <div class="rate">${RATINGS.map(r => `<button data-do="rate:${g.id}:${r}" aria-pressed="${g.ratings?.[q] === r}">${r}</button>`).join('')}</div>
        ${g.note ? `<details><summary>Notes</summary>${esc(g.note)}</details>` : ''}</div>`
    }).join('') || '<div class="empty">No goals yet.</div>'}</div></section>`
  }).join('')
}

/* Shell */

const STATUS = { saved: '', saving: '', offline: 'Not saved yet, will retry', key: 'GitHub key stopped working' }
const VIEWS = { today: todayView, week: weekView, quarter: quarterView, year: yearView }
const KEY_LINK = 'https://github.com/settings/personal-access-tokens/new?name=Goals+app&description=Reads+and+saves+my+goals&expires_in=none&contents=write'

function setupView(error = '') {
  return `<div class="setup"><h1>Connect this device</h1><p>You do this once per device. The key lets the app open your private goals.</p>
    <ol><li><a href="${KEY_LINK}" target="_blank" rel="noopener">Create a key on GitHub</a></li><li>Under repository access, pick “Only select repositories” and choose goals-data.</li><li>Generate it, copy it, and paste it here.</li></ol>
    <form><input class="field" name="key" type="password" placeholder="Paste key" aria-label="GitHub key" autocomplete="off"><button class="btn main">Connect</button><p class="err" role="alert">${error}</p></form></div>`
}

function html() {
  if (!d() || !hasKey() || store.status === 'key') return setupView(d() && store.status === 'key' ? 'The saved key stopped working. Paste a new one. Anything unsaved is still on this device.' : '')
  at.week ??= c.weekStart(floorDay())
  at.quarter ??= c.quarterOf(floorDay())
  if (!d().goals[at.goal]) at.goal = null
  return at.goal ? goalView() : VIEWS[at.view]()
}

const TABS = { today: 'circle-check-big', week: 'calendar-days', quarter: 'target', year: 'mountain' }
nav.innerHTML = '<span class="pill"></span>' + Object.entries(TABS).map(([v, i]) => `<button data-view="${v}">${icon(i)}${v[0].toUpperCase() + v.slice(1)}</button>`).join('')

function paintShell() {
  const root = document.documentElement, hour = new Date().getHours()
  root.dataset.part = hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : 'evening'
  dock.hidden = !!app.querySelector('.setup')
  const title = app.querySelector('h1')?.firstChild.textContent ?? ''
  bar.innerHTML = at.goal ? `<button class="glass round" data-do="back" aria-label="Back">${chev(-1)}</button><button class="title" data-do="top">${esc(title)}</button><button class="glass pill-btn" data-open="editgoal:${at.goal}">Edit</button>` : `<button class="title" data-do="top">${esc(title)}</button>`
  bar.classList.toggle('has-back', !!at.goal)
  app.classList.toggle('deep', !!at.goal)
  paintBar()
  nav.style.setProperty('--i', Object.keys(TABS).indexOf(at.view))
  nav.querySelectorAll('button').forEach(b => b.toggleAttribute('aria-current', b.dataset.view === at.view))
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--page').trim()
}

const paintBar = () => bar.classList.toggle('on', !dock.hidden && scrollY > (at.goal ? 70 : 34))
addEventListener('scroll', paintBar, { passive: true })

// Screens are redrawn whole, so the big rings pick up from where they last were.
const lastRing = {}
function sweepRings() {
  const arcs = app.querySelectorAll('[data-ring]')
  arcs.forEach(a => { a.style.transition = 'none'; a.style.strokeDashoffset = lastRing[a.dataset.ring] ?? 100 })
  if (arcs.length) app.offsetWidth
  arcs.forEach(a => { a.style.transition = ''; a.style.strokeDashoffset = lastRing[a.dataset.ring] = a.dataset.to })
}

let place
const here = () => [at.view, at.day, at.week, at.quarter, at.goal].join()
let shown
function render() {
  if (at.now !== today()) { if (at.day === at.now) at.day = today(); at.now = today(); at.week = at.quarter = null }
  app.classList.toggle('wide', at.view === 'week' && !at.goal)
  app.innerHTML = html()
  shown = JSON.stringify(d())
  paintShell()
  sweepRings()
  if (here() !== place) { app.classList.remove('enter'); app.offsetWidth; app.classList.add('enter') }
  place = here()
}

const busy = () => held || drag || (document.activeElement?.matches('#app input:not(.press), #app select'))
listen(() => {
  if (!busy() && (JSON.stringify(d()) !== shown || store.status === 'key' || at.now !== today())) return render()
  const s = document.getElementById('status')
  if (s) { s.textContent = STATUS[store.status]; s.dataset.s = store.status }
})

let toastTimer
function toast(text, undo) {
  toastEl.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`
  if (undo) toastEl.querySelector('button').onclick = () => { change(undo); toastEl.innerHTML = ''; render() }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastEl.innerHTML = '' }, 5000)
}
const set = (...path) => ({ path: path.slice(0, -1), value: path.at(-1) })

/* Checking off */

function check(act) {
  const [kind, id] = act.split(':')
  const stamp = at.view === 'today' ? at.day : today()
  if (kind === 'habit') {
    const h = d().habits[id], day = at.day, n = c.logged(d(), day, id)
    if (h.perWeek === 1) {
      const on = c.weekDays(c.weekStart(day)).filter(x => c.logged(d(), x, id))
      return [on.length ? on.map(x => set('log', x, id, null)) : [set('log', day, id, 1)], on.length ? `${h.title} cleared` : h.title]
    }
    const of = h.perDay ?? 1
    return n >= of ? [[set('log', day, id, null)], `${h.title} cleared`] : [[set('log', day, id, n + 1)], of > 1 ? `${h.title}, ${n + 1} of ${of}` : h.title]
  }
  if (kind === 'task') { const t = d().tasks[id]; return [[set('tasks', id, 'done', t.done ? null : stamp)], t.done ? 'Marked not done' : 'Task done'] }
  if (kind === 'bible') { const b = d().bible[id]; return [[set('bible', id, 'done', b.done ? null : stamp)], b.done ? 'Marked not finished' : `Finished ${b.book}`] }
  const g = d().goals[id]
  if (g.target) return [[set('goals', id, 'entries', uid(), { date: today(), n: 1 })], `Added 1 to ${g.title}`]
  return [[set('goals', id, 'done', g.done ? null : today())], g.done ? 'Marked not done' : 'Goal done']
}
function doCheck(act) {
  const habit = act.startsWith('habit:'), before = habit ? dayShare(at.day) : 1
  const [ops, text] = check(act), undo = change(ops), closed = before < 1 && dayShare(at.day) === 1
  toast(closed ? 'All habits done' : text, undo)
  localStorage.setItem('goals.holds', saved('goals.holds', 0) + 1)
  if (closed) { cheerEl.classList.remove('on'); cheerEl.offsetWidth; cheerEl.classList.add('on') }
  return closed
}

function buzz(closed) {
  const tick = document.getElementById('tick')
  if (navigator.vibrate) return navigator.vibrate(closed ? [12, 70, 12, 70, 40] : 12)
  for (const ms of closed ? [0, 120, 240] : [0]) setTimeout(() => tick.click(), ms)
}

let held = null, swallow = false, lastPointer = 0
const trace = (row, to, time) => row.querySelectorAll('.arc').forEach(a => {
  const goal = to(a.dataset)
  if (+goal < +a.dataset.len) a.classList.remove('none')
  a.style.transition = `stroke-dashoffset ${time}`
  a.style.strokeDashoffset = goal
})
const release = () => {
  if (held && !held.done) trace(held.row, x => x.now, '.3s ease-out')
  held?.row.classList.remove('holding', 'clearing')
  clearTimeout(held?.timer)
  held = null
}

app.addEventListener('pointerdown', e => {
  const el = e.target.closest('.press')
  if (!el || e.button || app.querySelector('.row.open')) return
  release()
  document.activeElement?.blur()
  const r = el.closest('.row, .tile')
  held = { el, row: r, x: e.clientX, y: e.clientY, t: Date.now(), done: false }
  r.classList.add('holding')
  const clearing = 'clears' in r.dataset
  r.classList.toggle('clearing', clearing)
  trace(r, x => clearing ? x.back : x.next, `${HOLD_MS}ms linear`)
  held.timer = setTimeout(() => {
    held.done = true
    const closed = doCheck(el.dataset.act)
    // Only the row's contents change here: iOS drops the haptic if the touched switch leaves the page.
    const i = [...app.querySelectorAll('.press')].indexOf(el)
    const fresh = document.createElement('div')
    fresh.innerHTML = html()
    r.classList.remove('holding', 'clearing')
    r.querySelector('.body').innerHTML = fresh.querySelectorAll('.press')[i].closest('.row, .tile').querySelector('.body').innerHTML
    r.classList.add('pop')
    buzz(closed)
  }, HOLD_MS)
})
app.addEventListener('pointermove', e => {
  if (held && !held.done && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 10) release()
})
app.addEventListener('pointercancel', () => { const done = held?.done; release(); if (done) render() })
addEventListener('pointerup', () => {
  lastPointer = Date.now()
  swallow = !held?.done
  if (!held) return
  const { done, el, t } = held
  release()
  if (done) return setTimeout(() => { if (!busy()) render() }, 120)
  if (Date.now() - t > 300) return
  // The wait lets touchend cancel the tap first, so it can't land on the screen that opens.
  if (el.dataset.open) setTimeout(() => open(el.dataset.open), 30)
  else toast('Hold to check off')
})
app.addEventListener('touchend', e => { if (swallow && e.target.closest('.press')) e.preventDefault() }, { passive: false })
app.addEventListener('contextmenu', e => { if (e.target.closest('.press')) e.preventDefault() })

/* Swipes */

const SWIPE = 176
let drag = null, swiped = 0
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const closeRows = () => app.querySelectorAll('.row.open').forEach(x => { x.classList.remove('open'); x.style.transform = '' })
function goDay(day) {
  const dir = day > at.day ? 1 : -1
  at.day = day
  place = here()
  render()
  if (!calm.matches) app.querySelector('.slide, .panel')?.animate([{ transform: `translateX(${dir * 45}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.32,.72,0,1)' })
}
app.addEventListener('pointerdown', e => {
  if (e.button || !e.isPrimary || e.target.closest('.swipe, input:not(.press), select')) return
  const row = e.target.closest('[data-swipe]'), el = row ?? (at.view === 'today' && !at.goal ? app.querySelector('.slide, .panel') : null)
  const was = row?.classList.contains('open')
  if (!was) closeRows()
  // The left edge belongs to the iPhone's own back swipe.
  if (el && e.clientX > 24) drag = { el, row, was, x: e.clientX, y: e.clientY, dx: 0, on: false }
})
addEventListener('pointermove', e => {
  if (!drag) return
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  if (!drag.on) {
    if (held?.done || Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return }
    if (Math.abs(dx) < 12) return
    drag.on = true
    drag.el.setPointerCapture(e.pointerId)
    drag.el.style.transition = 'none'
  }
  drag.dx = dx
  drag.el.style.transform = `translateX(${drag.row ? Math.max(Math.min(dx - (drag.was ? SWIPE : 0), 0), -SWIPE - 24) : dx * .6}px)`
})
const endDrag = cancelled => {
  if (!drag) return
  const { el, row, was, dx, on } = drag
  drag = null
  if (!on) { if (was) closeRows(); return }
  swiped = Date.now()
  el.style.transition = ''
  if (row) {
    const open = !cancelled && dx - (was ? SWIPE : 0) < -SWIPE / 2
    row.classList.toggle('open', open)
    row.style.transform = open ? `translateX(-${SWIPE}px)` : ''
  } else if (!cancelled && Math.abs(dx) > 60) goDay(c.addDays(at.day, dx < 0 ? 1 : -1))
  else el.style.transform = ''
}
addEventListener('pointerup', () => endDrag(false))
addEventListener('pointercancel', () => endDrag(true))
app.addEventListener('click', e => { if (Date.now() - swiped < 300) { e.preventDefault(); e.stopImmediatePropagation() } }, true)

/* Clicks and forms */

function moveTask(id, week) {
  const t = d().tasks[id]
  return [set('tasks', id, 'movedTo', week), set('tasks', uid(), { title: t.title, goal: t.goal ?? null, adds: t.adds ?? 0, note: t.note ?? '', week, at: Date.now(), carries: (t.carries ?? 0) + 1 })]
}
const act = (ops, text) => { toast(text, change(ops)); render() }

const DO = {
  theme() {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    localStorage.setItem('goals.theme', next)
    render()
  },
  plan() { at.view = 'week'; at.week = planWeek(); render(); scrollTo(0, 0) },
  restart() {
    const old = c.list(d().tasks).filter(t => t.week < c.weekStart(today()) && c.isOpen(t))
    act([set('restarted', today()), ...old.map(t => set('tasks', t.id, 'dropped', true))], 'Fresh start')
  },
  carry(id, week) {
    if ((d().tasks[id].carries ?? 0) >= 2) return open(`again:${id}:${week}`)
    act(moveTask(id, week), week === planWeek() ? 'Carried over' : `Moved to ${span(week)}`)
  },
  drop(id) { act([set('tasks', id, 'dropped', true)], 'Dropped') },
  verdict(id, v) { act([set('goals', id, 'verdict', d().goals[id].verdict === v ? null : v)], 'Saved') },
  less(id) { const last = c.list(d().goals[id].entries).sort((a, b) => a.date < b.date ? 1 : -1)[0]; act([set('goals', id, 'entries', last.id, null)], 'Took 1 off') },
  fold(key) {
    unfolded.has(key) ? unfolded.delete(key) : unfolded.add(key)
    localStorage.setItem('goals.open', JSON.stringify([...unfolded]))
    render()
  },
  back() { history.back() },
  top() { scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }) },
  rate(id, r) { const q = c.quarterOf(floorDay()); act([set('yearly', id, 'ratings', q, d().yearly[id].ratings?.[q] === r ? null : r)], 'Rating saved') },
}

function onClick(e) {
  const el = e.target.closest('button, .press')
  if (!el) return
  if (el.matches('.press')) {
    if (Date.now() - lastPointer > 700) {
      const i = [...app.querySelectorAll('.press')].indexOf(el)
      doCheck(el.dataset.act)
      render()
      app.querySelectorAll('.press')[i]?.focus()
    }
    return
  }
  const { view, go, day, open: what, do: job } = el.dataset
  if (view) { at.view = view; at.day = today(); at.week = at.quarter = at.goal = null; render(); scrollTo(0, 0) }
  if (day && at.view === 'today') { if (day !== at.day) goDay(day) }
  else if (day) { at.view = 'today'; at.day = day; render(); scrollTo(0, 0) }
  if (what) open(what)
  if (job) { const [name, ...args] = job.split(':'); DO[name](...args) }
  if (go) {
    const [unit, n] = go.split(':')
    if (unit === 'week') at.week = c.addDays(at.week, n * 7)
    if (unit === 'quarter') at.quarter = c.shiftQuarter(at.quarter, +n)
    render()
  }
}
app.addEventListener('click', onClick)
dock.addEventListener('click', onClick)
bar.addEventListener('click', onClick)
addEventListener('popstate', () => {
  if (!at.goal) return
  at.goal = null
  render()
  scrollTo(0, at.scroll)
})

app.addEventListener('change', e => {
  const id = e.target.dataset.log
  if (!id) return
  const v = parseFloat(e.target.value)
  toast('Logged', change([set('log', at.day, id, v >= 0 ? v : null)]))
})

app.addEventListener('submit', async e => {
  e.preventDefault()
  const v = Object.fromEntries(new FormData(e.target)), err = e.target.querySelector('.err')
  if (!v.key.trim()) { err.textContent = 'Paste your key first.'; return }
  err.textContent = 'Connecting…'
  if (await connect(v.key)) return render()
  const now = app.querySelector('.err')
  if (now) now.textContent = store.status === 'key' ? 'GitHub did not accept that key for goals-data. Check that it has access to that repository.' : 'Could not reach GitHub. Check your connection and try again.'
})

/* Dialogs */

const field = (name, label, value = '', type = 'text', attrs = '') => `<label>${label}<input class="field" name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`
const area = (name, label, value = '') => `<label>${label}<textarea class="field" name="${name}" rows="3">${esc(value)}</textarea></label>`
const choose = (name, label, options, value) => `<label>${label}<select class="field" name="${name}">${options.map(([k, t]) => `<option value="${esc(k)}" ${k === (value ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`

function show(title, body, save, { actions = '', label = 'Save', done = 'Saved', another } = {}) {
  dialog.innerHTML = `<form method="dialog"><div class="sheet-bar"><button type="button" class="btn" data-close>Cancel</button><h2>${title}</h2><button class="btn main">${label}</button></div>${body}<p class="err" role="alert"></p>${another ? '<button class="btn wide-btn" value="another">Add another</button>' : ''}${actions ? `<div class="sheet-acts">${actions}</div>` : ''}</form>`
  dialog.querySelector('form').onsubmit = e => {
    e.preventDefault()
    const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, x.trim()]))
    const result = save(v)
    if (typeof result === 'string') { dialog.querySelector('.err').textContent = result; return }
    dialog.close()
    if (result) act(result, done)
    if (e.submitter?.value === 'another') another(v)
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
const wire = (sel, ops, text) => { const b = dialog.querySelector(sel); if (b) b.onclick = () => { dialog.close(); act(ops(), text) } }
dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close() })

const TYPES = [['once', 'Do it once'], ['count', 'Reach a number'], ['monthly', 'A number each month'], ['judge', 'Judge at quarter end']]

const DELETE = '<button type="button" class="danger" data-del>Delete</button>'
const OPEN = {
  newtask(goal = '', week) {
    const now = c.weekStart(floorDay()), start = week ?? (at.view === 'week' && !at.goal && at.week > now ? at.week : now)
    const weeks = [...new Set([now, c.addDays(now, 7), c.addDays(now, 14), start])].sort()
    const goals = (w, chosen) => `<option value="">Choose a goal</option><option value="none" ${chosen === 'none' ? 'selected' : ''}>No goal</option>${goalOptions(weekQuarter(w), chosen)}`
    show('New task', field('title', 'Task', '', 'text', 'autofocus autocomplete="off"') + `<label>Goal<select class="field" name="goal">${goals(start, goal)}</select></label>` +
      `<div class="two">${choose('week', 'Week', weeks.map(w => [w, w === now ? 'This week' : w === c.addDays(now, 7) ? 'Next week' : span(w)]), start)}${choose('day', 'Day', [['', 'Any day'], ...c.weekDays(now).map((x, i) => [String(i), fmt(x, { weekday: 'long' })])])}</div>`,
    v => {
      if (!v.title) return 'Name the task first.'
      if (!v.goal) return 'Choose a goal, or pick “No goal”.'
      const g = d().goals[v.goal]
      return [set('tasks', uid(), { title: v.title, goal: g ? v.goal : null, adds: g?.target && !g.source ? 1 : 0, week: v.week, at: Date.now(), ...(v.day && { day: c.addDays(v.week, +v.day) }) })]
    }, { label: 'Add', done: 'Task added', another: v => OPEN.newtask(v.goal, v.week) })
    dialog.querySelector('[name=week]').onchange = e => { const s = dialog.querySelector('[name=goal]'); s.innerHTML = goals(e.target.value, s.value) }
  },
  task(id) {
    const t = d().tasks[id], q = weekQuarter(t.week)
    show('Task', field('title', 'Task', t.title) +
      `<label>Goal<select class="field" name="goal"><option value="">No goal</option>${goalOptions(q, t.goal)}</select></label>` +
      choose('day', 'Day', [['', 'Any day'], ...c.weekDays(t.week).map(x => [x, fmt(x, { weekday: 'long' })])], t.day) +
      field('adds', 'Adds to the goal’s number when done', t.adds ?? 0, 'number', 'min="0"') + area('note', 'Notes', t.note),
    v => {
      if (!v.title) return 'Name the task first.'
      return Object.entries({ title: v.title, goal: v.goal || null, day: v.day || null, adds: +v.adds || 0, note: v.note }).map(([k, x]) => set('tasks', id, k, x))
    }, { actions: (t.dropped ? '<button type="button" data-back>Restore</button>' : c.isOpen(t) ? '<button type="button" data-next>Move to next week</button><button type="button" data-drop>Drop</button>' : '') + DELETE })
    const next = dialog.querySelector('[data-next]')
    if (next) next.onclick = () => { dialog.close(); DO.carry(id, weekAfter(t)) }
    wire('[data-del]', () => [set('tasks', id, null)], 'Deleted')
    wire('[data-drop]', () => [set('tasks', id, 'dropped', true)], 'Dropped')
    wire('[data-back]', () => [set('tasks', id, 'dropped', null)], 'Restored')
  },
  later(id) {
    const weeks = [1, 2, 3, 4, 5, 6, 7, 8].map(n => c.addDays(planWeek(), n * 7))
    show('Move to a later week', choose('week', 'Week', weeks.map(w => [w, span(w)])), v => moveTask(id, v.week), { label: 'Move', done: 'Moved' })
  },
  again(id, week) {
    show('Do you still want this?', `<p>${esc(d().tasks[id].title)} has already moved twice.</p>`, () => moveTask(id, week), { actions: '<button type="button" class="danger" data-drop>Drop it</button>', label: 'Keep', done: 'Moved' })
    wire('[data-drop]', () => [set('tasks', id, 'dropped', true)], 'Dropped')
  },
  goal(id) {
    at.scroll = scrollY
    at.goal = id
    history.pushState(null, '')
    render()
    scrollTo(0, 0)
  },
  editgoal(id, areaName) {
    const isNew = id === 'new', g = isNew ? { type: 'once', area: areaName, quarter: at.quarter } : d().goals[id]
    const yearly = c.list(d().yearly).filter(y => y.area === g.area).map(y => [y.id, y.title])
    show(isNew ? `New ${at.quarter.slice(5)} goal` : 'Quarterly goal',
      field('title', 'Goal', g.title) +
      choose('yearly', 'Yearly goal', [['', 'None'], ...yearly], g.yearly) + choose('type', 'How it’s tracked', TYPES, g.type) +
      field('target', 'Number to reach', g.target ?? '', 'number', 'min="1"') + field('due', 'Due date (optional)', g.due ?? '', 'date') + area('note', 'Notes', g.note) +
      (isNew ? '' : field('reason', 'If you’re changing the goal, why? (optional)')),
    v => {
      const counts = v.type === 'count' || v.type === 'monthly'
      if (!v.title) return 'Name the goal first.'
      if (counts && !(+v.target > 0)) return 'Set the number you want to reach.'
      const next = { title: v.title, type: v.type, target: counts ? +v.target : null, due: v.due || null, yearly: v.yearly || null, note: v.note }
      if (isNew) return [set('goals', uid(), { ...Object.fromEntries(Object.entries(next).filter(([, x]) => x != null)), yearly: next.yearly, quarter: at.quarter, area: areaName, order: Date.now() })]
      const ops = Object.entries(next).map(([k, x]) => set('goals', id, k, x))
      if (['title', 'type', 'target', 'due'].some(k => (g[k] ?? null) !== next[k]))
        ops.push(set('goals', id, 'history', [...(g.history ?? []), { date: today(), title: g.title, type: g.type, target: g.target ?? null, due: g.due ?? null, reason: v.reason }]))
      return ops
    }, { actions: isNew ? '' : DELETE })
    wire('[data-del]', () => [set('goals', id, null)], 'Deleted')
  },
  year(id, areaName) {
    const isNew = id === 'new', g = isNew ? {} : d().yearly[id]
    show(isNew ? 'New yearly goal' : 'Yearly goal', field('title', 'Goal', g.title) + area('note', 'Notes', g.note), v => {
      if (!v.title) return 'Name the goal first.'
      return isNew ? [set('yearly', uid(), { ...v, area: areaName, order: Date.now(), ratings: {} })] : [set('yearly', id, 'title', v.title), set('yearly', id, 'note', v.note)]
    }, { actions: isNew ? '' : DELETE })
    wire('[data-del]', () => [set('yearly', id, null), ...c.list(d().goals).filter(x => x.yearly === id).map(x => set('goals', x.id, 'yearly', null))], 'Deleted')
  },
  habit(id) {
    const isNew = id === 'new', h = isNew ? { perDay: 1 } : d().habits[id], avg = h.kind === 'avg'
    show(isNew ? 'New habit' : 'Habit', field('title', 'Habit', h.title) + choose('icon', 'Icon', NAMES.map(n => [n, (n[0].toUpperCase() + n.slice(1)).replaceAll('-', ' ')]), isNew ? 'star' : look({ id, ...h }).name) + (avg
      ? (h.unscored ? '' : field('target', `Daily average to hit (${esc(h.unit)})`, h.target, 'number', 'min="1" step="any"'))
      : choose('unit', 'How often', [['day', 'Every day'], ['week', 'Some days each week']], h.perWeek ? 'week' : 'day') + field('times', 'Times per day, or days per week', h.perWeek ?? h.perDay, 'number', 'min="1"')),
    v => {
      if (!v.title) return 'Name the habit first.'
      if (avg) return [set('habits', id, 'title', v.title), set('habits', id, 'icon', v.icon), ...(v.target > 0 ? [set('habits', id, 'target', +v.target)] : [])]
      if (!(+v.times > 0) || (v.unit === 'week' && +v.times > 7)) return 'Use at least 1, and no more than 7 days a week.'
      const freq = { perDay: v.unit === 'day' ? +v.times : null, perWeek: v.unit === 'week' ? +v.times : null }
      if (isNew) return [set('habits', uid(), { title: v.title, icon: v.icon, start: floorDay(), order: Date.now(), ...Object.fromEntries(Object.entries(freq).filter(([, x]) => x)) })]
      return [set('habits', id, 'title', v.title), set('habits', id, 'icon', v.icon), ...Object.entries(freq).map(([k, x]) => set('habits', id, k, x))]
    }, { actions: isNew ? '' : '<button type="button" class="danger" data-end>Stop tracking</button>' })
    wire('[data-end]', () => [set('habits', id, 'end', c.addDays(today(), -1))], 'Stopped. Past days are kept')
  },
  prayer(w) {
    const now = d().prayer[w] ?? []
    show('Praying for this week', [0, 1, 2, 3, 4].map(i => field(`p${i}`, `${i + 1}`, now[i])).join(''), v => [set('prayer', w, Object.values(v))])
  },
  bible(mo) {
    show('Bible book', field('book', fmt(mo + '-01', { month: 'long' }), d().bible[mo]?.book), v => v.book ? [set('bible', mo, 'book', v.book)] : 'Name a book first.')
  },
}
function open(what) { const [kind, ...args] = what.split(':'); OPEN[kind](...args) }

render()
sync()
