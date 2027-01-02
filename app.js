import * as c from './core.js'
import { BOOKS, TESTAMENTS } from './bible.js'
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
const params = location.hostname === 'localhost' ? new URLSearchParams(location.search) : new Map()
const fake = params.get('now') ?? (params.get('today') && `${params.get('today')}T12:00`)
const clock = () => fake ? new Date(fake) : new Date()
const today = () => c.dayOf(clock())
const wide = () => innerWidth >= 960

const at = { view: wide() ? 'week' : 'today', day: today(), week: null, quarter: null, page: null, month: null, scroll: 0, now: today() }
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

// Digits slide when a number changes. A redraw mid-slide picks up where it was.
const lastNum = {}
const num = (key, n) => `<span class="num" data-num="${key}">${n}</span>`
function rollNumbers(root) {
  root.querySelectorAll('[data-num]').forEach(el => {
    const to = el.textContent, last = lastNum[el.dataset.num]
    const now = last?.to === to ? last : lastNum[el.dataset.num] = { to, from: last?.to ?? to, at: performance.now() }
    const gone = performance.now() - now.at
    if (now.from === to || gone > 450 || calm.matches) return
    el.style.setProperty('--d', +to > +now.from ? 1 : -1)
    el.style.setProperty('--t', `${-gone}ms`)
    el.innerHTML = [...to].map((ch, i) => { const was = now.from.at(i - to.length) ?? ''; return ch === was ? ch : `<span class="digit"><span class="out" aria-hidden="true">${was}</span><span class="in">${ch}</span></span>` }).join('')
    setTimeout(() => { el.textContent = to }, 450 - gone)
  })
}

const press = (act, on, label) => `<input type="checkbox" switch class="press" data-act="${act}" ${on ? 'checked' : ''} aria-label="${label}">`
function habitTile(h) {
  const n = c.logged(d(), at.day, h.id), of = h.perDay, full = n >= of, { name, color } = look(h)
  return `<li class="tile" style="${color}"${full && of === 1 ? ' data-clears' : ''}>${editable(at.day) ? press(`habit:${h.id}`, full, `${esc(h.title)}${of > 1 ? `, ${n} of ${of}` : ''}`) : ''}
    <div class="body"><span class="orb${full ? ' full' : ''}"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(n, of, 84, 35, 5, n - 1)}</svg>${full ? CHECK : icon(name)}</span><button class="label" data-open="habit:${h.id}">${esc(h.title)}${of > 1 ? `<small>${n} of ${of}</small>` : ''}</button></div></li>`
}
function weeklyCard(h) {
  const n = c.weekCount(d(), h, c.weekStart(at.day)), of = h.perWeek, full = n >= of, { name, color } = look(h)
  const goal = c.pageGoal(h), read = goal && c.pagesIn(d(), h.id, c.weekStart(at.day)).n
  if (goal) return `<li class="tile card glass" style="${color}"><div class="body"><span class="orb${full ? ' full' : ''}"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(read, goal, 84, 35, 6.5)}</svg>${full ? CHECK : icon(name)}</span><span class="label">${esc(h.title)}<small>${full ? 'Done' : read >= goal ? 'Ready to complete' : `${read} of ${goal}`}</small></span></div><button class="more all" data-open="habit:${h.id}" aria-label="Open ${esc(h.title)}"></button></li>`
  const on = of === 1 ? full : c.logged(d(), at.day, h.id) > 0
  const sub = of === 1 ? (full ? 'Done' : 'Once') : `${n} of ${of}${on ? ', done today' : ''}`
  return `<li class="tile card glass" style="${color}"${on && of === 1 ? ' data-clears' : ''}>${editable(at.day) ? press(`habit:${h.id}`, on, `${esc(h.title)}, ${n} of ${of} this week`) : ''}
    <div class="body"><span class="orb${full ? ' full' : ''}"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(n, of, 84, 35, 6.5, of === 1 ? 0 : n - 1)}</svg>${on || full ? CHECK : icon(name)}</span><button class="label" data-open="habit:${h.id}">${esc(h.title)}<small>${sub}</small></button></div></li>`
}

function hoursCard(h) {
  const v = d().log[at.day]?.[h.id], open = editable(at.day), name = esc(h.title)
  const step = (by, sign, label, on) => `<button data-do="hours:${h.id}:${by}" aria-label="${label}" ${open && on ? '' : 'disabled'}>${sign}</button>`
  return `<div class="glass widget" style="${look(h).color}"><button data-open="habit:${h.id}">${icon(look(h).name)}${name}<small>${esc(h.unit)}</small></button>
    <span class="entry"><input data-log="${h.id}" type="number" inputmode="decimal" min="0" max="24" step="any" placeholder="–" value="${v ?? ''}" aria-label="${name}, ${esc(h.unit)}" ${open ? '' : 'disabled'}>${step(-.5, '−', `Half an hour less, ${name}`, v != null)}${step(.5, '+', `Half an hour more, ${name}`, !(v >= 24))}</span></div>`
}

const daily = day => c.habitsIn(d(), c.weekStart(day), day).filter(h => h.perDay && c.isActive(h, day))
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
  const paced = goalsIn(weekQuarter(wk)).filter(g => (g.target || g.due) && !g.carriedTo && !g.dropped)
  const good = paced.filter(g => c.progress(d(), g, today()).state !== 'behind').length
  const parts = [
    ['Habits', hs.filter(h => c.logged(d(), day, h.id) >= h.perDay).length, hs.length, dayShare(day), 'red', 'today'],
    ['Tasks', tasks.filter(t => t.done).length, tasks.length, null, 'green', 'this week'],
    ['Goals', good, paced.length, null, 'cyan', 'on pace'],
  ]
  return `<section class="glass hero"><svg viewBox="0 0 132 132" role="img" aria-label="${parts.map(([t, n, of, , , w]) => `${t}: ${n} of ${of} ${w}`).join('. ')}">${parts.map(([t, n, of, share, color], i) => {
    const r = 58 - i * 16.5, left = 100 - 100 * (share ?? (of ? n / of : 0))
    return `<g style="--c:var(--${color})"><circle class="track" cx="66" cy="66" r="${r}" stroke-width="13.5"/><circle class="arc" data-ring="${t}" data-to="${left}" cx="66" cy="66" r="${r}" pathLength="100" stroke-width="13.5" transform="rotate(-90 66 66)" style="stroke-dasharray:100 100;stroke-dashoffset:${left}"/></g>`
  }).join('')}</svg><dl>${parts.map(([t, n, of, , color, w]) => `<div style="--c:var(--${color})"><dt>${t}</dt><dd>${num(t, n)}<i>/${of}</i> <small>${w}</small></dd></div>`).join('')}</dl></section>`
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
  let out = heading(title, fmt(day, { weekday: day === today() ? 'long' : undefined, month: 'long', day: 'numeric' }) + (day === today() && clock().getHours() < c.DAY_ENDS ? `, until ${c.DAY_ENDS} AM` : ''))
  out += weekStrip(day)
  if (day < d().start) return out + `<div class="panel"><strong>Your plan starts ${fmt(d().start, { weekday: 'long', month: 'long', day: 'numeric' })}</strong><p>Until then, look over Q1 and line up tasks for the first week.</p><button class="btn main" data-view="quarter">Look over Q1</button></div>`
  if (day === today() && day >= d().scoreFrom && c.daysBetween(c.lastActive(d()), day) >= 7)
    return out + `<div class="panel"><strong>Pick up from today</strong><p>Nothing from the time away is waiting for you. Unfinished tasks from past weeks get dropped, and your goals stay as they are.</p><button class="btn main" data-do="restart">Start fresh</button></div>`

  const habits = c.habitsIn(d(), wk, day).filter(h => c.isActive(h, day))
  const tap = habits.filter(h => h.kind !== 'avg'), typed = habits.filter(h => h.kind === 'avg')
  out += '<div class="slide">' + rings(day)
  const wrap = day === today() && wrapDue()
  if (wrap) out += `<section><button class="btn main" data-open="wrap:${wrap}">Wrap up ${wrap.slice(5)}</button></section>`
  if (day === today() && isSunday()) out += `<section><button class="btn main" data-do="plan">Plan next week</button></section>`
  const weekly = tap.filter(h => h.perWeek)
  const hint = day > today() ? 'Not open yet' : !editable(day) ? 'Locked after 7 days' : saved('goals.holds', 0) < 5 ? 'Hold to check off' : ''
  out += `<section><h2>Habits${hint ? `<span>${hint}</span>` : ''}</h2><ul class="tiles">${tap.filter(h => h.perDay).map(habitTile).join('')}</ul></section>`
  if (weekly.length) out += `<section><h2>Weekly habits</h2><ul class="pair">${weekly.map(weeklyCard).join('')}</ul></section>`
  out += `<section class="pair">${typed.map(hoursCard).join('')}</section>`
  const tasks = c.tasksIn(d(), wk).filter(t => !t.movedTo && !t.dropped)
  const mine = tasks.filter(t => t.day === day), rest = tasks.filter(t => t.day !== day)
  if (mine.length) out += group('Planned for this day', mine.map(taskRow).join(''))
  out += group('This week', rest.map(taskRow).join('') || (mine.length ? '<li class="empty">Everything else is planned for this day.</li>' : '<li class="empty">No tasks yet.</li>'), '<button data-view="week">Open week</button>')
  const prayers = (d().prayer[wk] ?? []).filter(Boolean)
  out += group('Praying for', prayers.map(p => `<li class="row plain"><div class="body"><span class="name">${esc(p)}</span></div></li>`).join('') || '<li class="empty">Pick 5 things for this week.</li>', `<button data-open="prayer:${wk}">Edit</button>`)
  const mo = day.slice(0, 7), { book, done } = d().bible[mo] ?? {}, of = BOOKS[book], n = of && Object.keys(c.chaptersRead(d(), book)).length
  out += group('Bible book this month', of ? row({ color: areaColor('Spiritual'), open: `bible:${mo}`, n: done ? of : n, of, name: book, meta: done ? 'Finished' : `${n} of ${of} ${of === 1 ? 'chapter' : 'chapters'}` }) : `<li class="empty">None chosen for ${fmt(day, { month: 'long' })}.</li>`, of ? '' : `<button data-open="editbible:${mo}">Choose</button>`)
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
      const of = c.asOf(h, x).perDay ?? 1
      return `<td><span class="cell ${v >= of ? 'yes' : v ? 'part' : ''}" role="img" aria-label="${v ?? 0} of ${of}"></span></td>`
    }).join('')
    let sum
    if (h.kind === 'avg') {
      const vals = days.map(x => d().log[x]?.[h.id]).filter(v => v != null)
      sum = vals.length ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : ''
    } else sum = h.perWeek ? `${c.weekCount(d(), h, w)}/${h.perWeek}` : `${days.filter(x => c.logged(d(), x, h.id) >= (c.asOf(h, x).perDay ?? 1)).length}/${days.filter(x => c.isActive(h, x)).length}`
    return `<tr style="${look(h).color}"><th scope="row"><button data-open="habit:${h.id}">${icon(look(h).name)}${esc(h.title)}</button></th>${cells}<td>${sum}</td></tr>`
  }).join('')
  return `<section><h2>Habits<button data-open="edithabit:new">Add</button></h2><div class="list"><table class="grid"><thead><tr><th></th>${head}<th></th></tr></thead><tbody>${rows}</tbody></table></div></section>`
}

const goalOptions = (q, chosen) => AREAS.map(a => {
  const opts = goalsIn(q).filter(g => g.area === a && (g.id === chosen || !(g.carriedTo || g.dropped))).map(g => `<option value="${g.id}" ${g.id === chosen ? 'selected' : ''}>${esc(g.title)}</option>`).join('')
  return opts && `<optgroup label="${a}">${opts}</optgroup>`
}).join('')
// A week that straddles two quarters belongs to the one its Thursday falls in.
const weekQuarter = w => c.quarterOf([c.addDays(w, 3), d().start].sort()[1])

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
  const p = c.progress(d(), g, today()), closed = p.state === 'closed'
  const line = g.target ? `<span class="track-line" style="display:block"><b style="width:${Math.min(p.n / p.of, 1) * 100}%"></b>${p.state !== 'done' && !closed && p.share ? `<i style="left:${p.share * 100}%"></i>` : ''}</span>` : ''
  const due = g.type === 'once' && g.due && !g.done ? `Due ${short(g.due)}` : ''
  const sub = [g.target ? `<span class="${p.state === 'behind' ? 'late' : ''}">${p.text}</span>` : '', g.type === 'judge' || closed && !g.target ? p.text : '', !g.yearly ? 'No yearly goal' : ''].filter(Boolean).join(', ') + line
  const act = !closed && g.type !== 'judge' && g.source !== 'bible' && `goal:${g.id}`
  return row({ color: areaColor(g.area), act, open: `goal:${g.id}`, n: g.target ? p.n : p.state === 'done' ? 1 : 0, of: p.of ?? 1, name: g.title, off: closed, clears: !g.target && !!g.done, sub, meta: g.target ? '' : p.state === 'behind' ? p.text : due, late: p.state === 'behind' })
}

const chip = a => `<i class="chip" style="${areaColor(a)}">${icon(AREA_LOOK[a][0])}</i>${a}`
function quarterView() {
  const q = at.quarter, [a, b] = c.quarterRange(q), len = c.daysBetween(a, b) + 1
  const n = c.daysBetween(a, today()) + 1
  const when = n < 1 ? `Starts in ${1 - n} ${n === 0 ? 'day' : 'days'}` : n > len ? 'Finished' : `Day ${n} of ${len}`
  const all = goalsIn(q).map(g => ({ g, state: c.progress(d(), g, today()).state }))
  const rows = xs => xs.map(x => goalRow(x.g)).join('')
  const behind = all.filter(x => x.state === 'behind')
  const wrap = c.daysBetween(today(), b) <= 6 && b >= d().start ? `<section><button class="btn${d().wrapped?.[q] ? '' : ' main'}" data-open="wrap:${q}">Wrap up ${q.slice(5)}</button></section>` : ''
  return heading(`${q.slice(5)} ${q.slice(0, 4)}`, when, 'quarter') + wrap + (behind.length ? group('Behind pace', rows(behind)) : '') + AREAS.map(area => {
    const mine = all.filter(x => x.g.area === area), done = mine.filter(x => x.state === 'done'), left = mine.filter(x => x.state === 'ok' || x.state === 'closed')
    const late = mine.length - done.length - left.length, open = unfolded.has(area), doneKey = `${area}-done`, showDone = unfolded.has(doneKey)
    return `<section><div class="list" style="${areaColor(area)}"><button class="fold" data-do="fold:${area}" aria-expanded="${open}"><span class="orb"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(mine.length ? done.length / mine.length : 0, 1, 84, 37, 7)}</svg>${icon(AREA_LOOK[area][0])}</span>
      <span class="name">${area}<small>${mine.length ? `${done.length} of ${mine.length} done` : 'No goals yet'}${late ? `, ${late} behind` : ''}</small></span>${chev(1)}</button>${open ? `<ul>${rows(left)}</ul>
      ${done.length ? `<button class="fold small" data-do="fold:${doneKey}" aria-expanded="${showDone}"><span class="name">${done.length} finished</span>${chev(1)}</button>${showDone ? `<ul>${rows(done)}</ul>` : ''}` : ''}<button class="fold small add" data-open="editgoal:new:${area}">Add goal</button>` : ''}</div></section>`
  }).join('')
}

const verdicts = g => `<div class="rate">${['Met', 'Partly', 'Missed'].map(x => `<button data-do="verdict:${g.id}:${x}" aria-pressed="${g.verdict === x}">${x}</button>`).join('')}</div>`
const ratings = (g, q) => `<div class="rate">${RATINGS.map(r => `<button data-do="rate:${g.id}:${r}:${q}" aria-pressed="${g.ratings?.[q] === r}">${r}</button>`).join('')}</div>`

/* Quarter wrap-up */

function wrapDue() {
  const now = c.quarterOf(today()), q = c.daysBetween(today(), c.quarterRange(now)[1]) <= 6 ? now : c.shiftQuarter(now, -1), end = c.quarterRange(q)[1]
  return end >= d().start && c.daysBetween(end, today()) <= 30 && !d().wrapped?.[q] ? q : null
}
function wrapView(q) {
  const next = c.shiftQuarter(q, 1), all = goalsIn(q).map(g => ({ g, p: c.progress(d(), g, today()) }))
  const judged = all.filter(x => x.g.type === 'judge'), ahead = goalsIn(next).map(g => g.title)
  // A goal the plan already repeats next quarter needs no decision.
  const left = all.filter(x => x.g.type !== 'judge' && ['ok', 'behind'].includes(x.p.state) && !ahead.includes(x.g.title))
  const scores = scoredWeeks().filter(x => weekQuarter(x.w) === q).map(x => x.score)
  const stats = [[`${all.filter(x => x.g.type === 'judge' ? x.g.verdict === 'Met' : x.p.state === 'done').length}/${all.length}`, 'Goals met'], [scores.length ? `${average(scores)}%` : '–', 'Average week'], [left.length, 'To decide']]
  const yearly = AREAS.flatMap(a => c.list(d().yearly).filter(g => g.area === a).sort((x, y) => x.order - y.order))
  const card = (g, body) => `<div class="goal"><div class="head"><span class="name">${esc(g.title)}</span></div>${body}</div>`
  return `<div class="goalpage"><header><h1>Wrap up ${q.slice(5)}<span class="sub">Judge it, then choose what moves to ${next.slice(5)}${status()}</span></h1></header>
    <section class="stats">${stats.map(([n, t]) => `<div class="glass"><b>${n}</b>${t}</div>`).join('')}</section>
    ${group('Not finished', left.map(({ g, p }) => `<li class="row plain stack"><div class="body"><span class="name">${esc(g.title)}${p.text ? `<small>${p.text}</small>` : ''}</span><span class="acts">${g.type === 'once' ? `<button data-do="finished:${g.id}">Done</button>` : ''}<button data-do="carrygoal:${g.id}">Move ${g.type === 'count' ? `${g.target - p.n} ` : ''}to ${next.slice(5)}</button><button data-do="dropgoal:${g.id}">Drop</button></span></div></li>`).join('') || '<li class="empty">Nothing left to decide.</li>')}
    ${judged.length ? `<section><h2>How did these go?</h2><div class="list">${judged.map(({ g }) => card(g, verdicts(g))).join('')}</div></section>` : ''}
    <section><h2>Yearly goals</h2><div class="list">${yearly.map(g => card(g, ratings(g, q))).join('')}</div></section>
    <section><button class="btn main wide-btn" data-do="wrapped:${q}">Finish ${q.slice(5)}</button></section></div>`
}

function goalHistory(g) {
  const items = g.source === 'bible'
    ? Object.values(d().bible).filter(b => b.done && c.quarterOf(b.done) === g.quarter).map(b => ({ date: b.done, text: b.book, n: 1 }))
    : [...Object.values(g.entries ?? {}).map(e => ({ ...e, text: 'Added' })), ...c.list(d().tasks).filter(t => t.goal === g.id && t.done).map(t => ({ date: t.done, text: t.title, n: t.adds ?? 0 }))]
  return items.sort((a, b) => a.date < b.date ? 1 : -1)
}

let plot = null
function paceChart(g, from, to, items) {
  const days = c.daysBetween(from, to), end = today() < to ? today() : to
  const steps = items.map(x => ({ ...x, date: c.countedOn(g, x.date) })).filter(x => x.n && x.date >= from && (g.due || x.date <= to))
    .map(x => ({ ...x, date: x.date > to ? to : x.date })).reverse()
  const total = steps.reduce((a, x) => a + x.n, 0), top = Math.max(g.target, total)
  const x = day => 6 + c.daysBetween(from, day) / days * 314, y = v => 122 - v / top * 108
  let n = 0
  const line = `M6 ${y(0)}` + steps.map(s => `H${x(s.date)}V${y(n += s.n)}`).join('') + `H${x(end)}`
  plot = { from, to, end, days, steps, target: g.target }
  const rest = `<span class="key"><i></i>You</span><span class="key pace"><i></i>Pace to reach ${g.target}</span>`
  return `<section><h2>Progress</h2><div class="glass chart"><svg viewBox="0 0 326 128" role="img" aria-label="${total} of ${g.target} by ${short(end)}. The steady pace line reaches ${g.target} on ${short(to)}.">
    <path class="base" d="M6 122H320"/><path class="area" d="${line}V122H6Z"/><path class="ideal" d="M6 122L${x(to)} ${y(g.target)}"/><path class="line" d="${line}"/><circle cx="${x(end)}" cy="${y(total)}" r="5"/><path class="cross" d="M0 8V122"/></svg>
    <div class="ends"><span>${short(from)}</span><span>${short(to)}</span></div><p class="readout" data-rest="${esc(rest)}">${rest}</p></div></section>`
}
function readChart(box, clientX) {
  const r = box.getBoundingClientRect(), i = Math.max(0, Math.min(c.daysBetween(plot.from, plot.end), Math.round(((clientX - r.left) / r.width * 326 - 6) / 314 * plot.days)))
  const day = c.addDays(plot.from, i), n = plot.steps.filter(s => s.date <= day).reduce((a, s) => a + s.n, 0)
  box.querySelector('.cross').setAttribute('transform', `translate(${6 + i / plot.days * 314})`)
  box.classList.add('on')
  box.parentElement.querySelector('.readout').textContent = `${short(day)}: ${n} done, pace ${Math.floor(plot.target * (i + 1) / (plot.days + 1))}`
}

/* Habit page */

const often = h => h.kind === 'avg' ? (h.unscored ? 'Tracked, not scored' : `Aim to average ${h.target} ${esc(h.unit)}`)
  : h.perWeek === 1 ? 'Once a week' : h.perWeek ? `${h.perWeek} days a week` : h.perDay > 1 ? `${h.perDay} times a day` : 'Every day'
const shareOf = (h, v) => h.unscored ? 0 : Math.min((v ?? 0) / (h.target ?? h.perDay ?? 1), 1)

function calendar(h) {
  const [a, b] = c.monthRange(`${at.month}-01`), blanks = (c.parse(a).getDay() + 6) % 7
  const cells = Array.from({ length: +b.slice(8) }, (_, i) => {
    const x = c.addDays(a, i), v = d().log[x]?.[h.id], then = c.asOf(h, x), s = shareOf(then, v), live = c.isActive(h, x) && x <= today()
    const said = v == null ? 'nothing logged' : h.kind === 'avg' ? `${v} ${h.unit}` : then.perDay > 1 ? `${v} of ${then.perDay}` : 'done'
    return `<button data-day="${x}" class="${s === 1 ? 'full' : ''}${x === today() ? ' now' : ''}" ${live ? '' : 'disabled'} ${s && s < 1 ? `style="--p:${Math.round(18 + s * 42)}%"` : ''} aria-label="${short(x)}, ${said}"><b>${i + 1}</b>${h.kind === 'avg' ? `<small>${v ?? ''}</small>` : ''}</button>`
  }).join('')
  return `<section><h2>${fmt(a, { month: 'long', year: 'numeric' })}<span class="months"><button data-go="month:-1" aria-label="Previous month" ${a <= h.start ? 'disabled' : ''}>${chev(-1)}</button><button data-go="month:1" aria-label="Next month" ${b >= today() ? 'disabled' : ''}>${chev(1)}</button></span></h2>
    <div class="glass cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span>${x}</span>`).join('')}${blanks ? `<span style="grid-column:span ${blanks}"></span>` : ''}${cells}</div></section>`
}

const pageDay = () => at.day > today() ? today() : at.day
function pagesPart(h, goal) {
  const w = c.weekStart(pageDay()), { from, to, n } = c.pagesIn(d(), h.id, w), done = c.weekCount(d(), h, w) > 0, open = editable(pageDay())
  const box = (key, label, v) => `<label class="glass widget"><span>${label}</span><span class="entry"><input data-page="${key}" type="number" inputmode="numeric" min="0" step="1" placeholder="–" value="${v ?? ''}" ${open ? '' : 'disabled'}></span></label>`
  const state = done ? 'Done this week' : n >= goal ? `You read ${n} pages` : n ? `${goal - n} ${goal - n === 1 ? 'page' : 'pages'} left` : from == null ? 'What page are you starting on?' : 'Update your page as you read'
  return `<div data-live><div class="hold"><span class="dial"><svg viewBox="0 0 220 220" aria-hidden="true">${ring(n, goal, 220, 94, 17)}</svg><span class="count">${num(`pages-${h.id}-${w}`, n)}<small>of ${goal} pages</small></span></span></div>
    <p class="state">${state}</p>${open && !done && n >= goal ? `<section><button class="btn main wide-btn" data-do="readdone:${h.id}">Complete</button></section>` : ''}</div>
    <section class="pair">${box('from', 'Started on page', from)}${box('to', 'Now on page', to)}</section>
    <div data-live>${open && (done || n) ? `<section class="sheet-acts">${n ? `<button data-open="newbook:${h.id}">Start a new book</button>` : ''}${done ? `<button data-do="readdone:${h.id}">Mark not done</button>` : ''}</section>` : ''}</div>`
}

function habitView(id) {
  const h = { id, ...d().habits[id] }, now = today(), score = h.unscored ? null : c.consistency(d(), h, now)
  const back = (n, f) => Array.from({ length: n }, (_, i) => c.addDays(now, -i)).filter(x => c.isActive(h, x)).map(x => [d().log[x]?.[id], x]).filter(([v, x]) => f ? f(v, x) : v != null).map(([v]) => v)
  const mean = n => { const vs = back(n); return vs.length ? +(vs.reduce((a, v) => a + v, 0) / vs.length).toFixed(1) : '–' }
  const full = (v, x) => v >= (c.asOf(h, x).perDay ?? 1), all = Object.entries(d().log).filter(([x, l]) => h.kind === 'avg' ? l[id] != null : full(l[id], x)).length
  const before = c.addDays(now, -30) >= c.addDays(h.start, 14) ? c.consistency(d(), h, c.addDays(now, -30)) : null, change = score - before
  const said = score == null ? (h.unscored ? '' : h.perWeek ? 'Shows after your first full week' : 'Shows after your first full day') : before == null || !change ? 'Consistency' : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} from a month ago`
  const stats = h.kind === 'avg' ? [[mean(7), '7-day average'], [mean(30), '30-day average'], [all, 'Days logged']]
    : [h.perWeek ? [`${c.weekCount(d(), h, c.weekStart(now))}/${h.perWeek}`, 'This week'] : [back(7, full).length, 'Of the last 7 days'], [back(30, full).length, 'Of the last 30 days'], [all, 'Days in all']]
  const pages = c.pageGoal(h)
  if (pages) stats[0] = [score ?? '–', 'Consistency']
  if (pages) return `<div class="goalpage" style="${look(h).color}"><header><h1>${esc(h.title)}<span class="sub">${span(c.weekStart(pageDay()))}${status()}</span></h1></header>${pagesPart(h, pages)}
    <section class="stats">${stats.map(([n, t]) => `<div class="glass"><b>${n}</b>${t}</div>`).join('')}</section>${calendar(h)}</div>`
  return `<div class="goalpage" style="${look(h).color}"><header><h1>${esc(h.title)}<span class="sub">${often(h)}</span></h1></header>
    <div class="hold"><span class="dial"><svg viewBox="0 0 220 220" aria-hidden="true">${ring((score ?? 0) / 100, 1, 220, 94, 17)}</svg><span class="count">${h.unscored ? `${mean(30)}<small>${esc(h.unit)} a day</small>` : score == null ? icon(look(h).name) : `${num(`habit-${id}`, score)}<small>out of 100</small>`}</span></span></div>
    <p class="state">${said}${score == null ? '' : `<small>Recent ${h.perWeek ? 'weeks' : 'days'} count more. A miss lowers it a little and never resets it.</small>`}</p>
    <section class="stats">${stats.map(([n, t]) => `<div class="glass"><b>${n}</b>${t}</div>`).join('')}</section>${calendar(h)}</div>`
}

function bibleView(mo) {
  const { book } = d().bible[mo], of = BOOKS[book], read = c.chaptersRead(d(), book), n = Object.keys(read).length, left = of - n
  const chapters = Array.from({ length: of }, (_, i) => {
    const on = !!read[i + 1]
    return `<li class="tile"${on ? ' data-clears' : ''}>${press(`chapter:${mo}:${i + 1}`, on, `${book} ${i + 1}`)}<div class="body"><span class="orb${on ? ' full' : ''}"><svg viewBox="0 0 84 84" aria-hidden="true">${ring(on ? 1 : 0, 1, 84, 35, 6)}</svg><b>${i + 1}</b></span></div></li>`
  }).join('')
  return `<div class="goalpage" style="${areaColor('Spiritual')}"><header><h1>${book}<span class="sub">Bible book for ${fmt(mo + '-01', { month: 'long' })}${status()}</span></h1></header>
    <div class="hold"><span class="dial"><svg viewBox="0 0 220 220" aria-hidden="true">${ring(n, of, 220, 94, 17)}</svg><span class="count">${num(`bible-${book}`, n)}<small>of ${of} ${of === 1 ? 'chapter' : 'chapters'}</small></span></span></div>
    <p class="state">${left ? `${left} ${left === 1 ? 'chapter' : 'chapters'} left` : 'Finished'}<small>Hold a chapter to mark it read. Hold it again to undo.</small></p>
    <section><h2>Chapters</h2><ul class="tiles chapters">${chapters}</ul></section></div>`
}

function goalView(id) {
  const g = { id, ...d().goals[id] }, p = c.progress(d(), g, today())
  const [from, end] = c.goalRange(g, today())
  const left = Math.max(c.daysBetween(today(), end), 0), days = `${left} ${left === 1 ? 'day' : 'days'} left`
  const closed = p.state === 'closed', can = !closed && g.type !== 'judge' && g.source !== 'bible'
  let dial, state, stats = ''
  if (g.target) {
    const pace = Math.floor(g.target * p.share), gap = p.n - pace, more = Math.max(g.target - p.n, 0)
    state = p.state === 'done' ? 'Goal reached' : p.over ? p.text : g.type === 'monthly' && !more ? `Done for ${fmt(from, { month: 'long' })}` : gap < 0 ? `Behind by ${-gap}` : gap ? `Ahead by ${gap}` : 'On pace'
    dial = `${ring(p.n, p.of, 220, 94, 17)}${g.target > 6 && p.share && p.state !== 'done' ? `<line class="pace" x1="110" y1="5" x2="110" y2="27" transform="rotate(${p.share * 360} 110 110)"/>` : ''}</svg><span class="count">${num(`goal-${id}`, p.n)}<small>of ${p.over ? '3 months' : `${g.target}${g.type === 'monthly' ? ' this month' : ''}`}</small></span>`
    if (g.type === 'monthly') stats = c.goalMonths(d(), g, today()).map(m => `<div class="glass"><b>${m.n}/${g.target}</b>${fmt(m.from, { month: 'long' })}</div>`).join('')
    else if (more && !closed) stats = [[pace, 'Pace for today'], [more, 'Left to go'], [Math.ceil(more / Math.max(left / 7, 1)), 'A week to finish']].map(([n, t]) => `<div class="glass"><b>${num(`${t}-${id}`, n)}</b>${t}</div>`).join('')
  } else {
    const done = p.state === 'done'
    state = g.type === 'judge' ? g.verdict ?? 'Judged at the end of the quarter' : done ? `Done ${short(g.done)}` : p.state === 'behind' ? `Overdue since ${short(g.due)}` : g.due ? `Due ${short(g.due)}` : 'Not done yet'
    dial = `${ring(done ? 1 : 0, 1, 220, 94, 17)}</svg><span class="count">${done ? CHECK : icon(AREA_LOOK[g.area][0])}</span>`
  }
  if (closed) state = g.carriedTo ? `Moved to ${g.carriedTo.slice(5)}` : 'Dropped'
  const tasks = c.list(d().tasks).filter(t => t.goal === id && c.isOpen(t)).sort((a, b) => a.week < b.week ? -1 : 1)
  const past = goalHistory(g), recent = past.slice(0, 10)
  const versions = (g.history ?? []).slice().reverse().map(h => `<li>Until ${short(h.date)}: ${esc(h.title)}${h.target ? `, target ${h.target}` : ''}${h.due ? `, due ${short(h.due)}` : ''}${h.reason ? `. ${esc(h.reason)}` : ''}</li>`).join('')
  const yearly = d().yearly[g.yearly]
  return `<div class="goalpage" style="${areaColor(g.area)}"><header><h1>${esc(g.title)}<span class="sub">${g.quarter.slice(5)} ${g.area}${p.state === 'done' || closed ? '' : `, ${days}`}${status()}</span></h1></header>
    <div class="tile hold"${!g.target && g.done ? ' data-clears' : ''}>${can ? press(`goal:${id}`, p.state === 'done', esc(g.title)) : ''}<div class="body"><span class="dial"><svg viewBox="0 0 220 220" aria-hidden="true">${dial}</span></div></div>
    <p class="state${p.state === 'behind' ? ' late' : ''}">${state}${can && p.state !== 'done' ? `<small>${g.target ? 'Hold the ring to add 1' : 'Hold the ring when it’s done'}</small>` : g.source === 'bible' ? '<small>Counts each Bible book you finish</small>' : ''}</p>
    ${closed ? `<section><button class="btn wide-btn" data-do="reopen:${id}">Bring back to ${g.quarter.slice(5)}</button></section>` : ''}
    ${g.type === 'judge' ? `<section>${verdicts(g)}</section>` : ''}
    ${stats ? `<section class="stats">${stats}</section>` : ''}
    ${g.target > 2 && today() > from ? paceChart(g, from, end, past) : ''}
    ${yearly ? `<section><h2>Part of</h2><div class="list empty">${esc(yearly.title)}</div></section>` : ''}
    ${g.note ? `<section><h2>Notes</h2><div class="list empty pre">${esc(g.note)}</div></section>` : ''}
    ${group('Tasks', tasks.map(taskRow).join('') || '<li class="empty">No open tasks for this goal.</li>', `<button data-open="newtask:${id}">Add</button>`)}
    ${past.length ? group('History', recent.map(x => `<li class="row plain"><div class="body"><span class="name">${esc(x.text)}<small>${fmt(x.date, { weekday: 'short', month: 'short', day: 'numeric' })}</small></span>${x.n ? `<span class="meta">+${x.n}</span>` : ''}</div></li>`).join('') + (past.length > 10 ? `<li class="empty">And ${past.length - 10} earlier</li>` : ''), Object.keys(g.entries ?? {}).length ? `<button data-do="less:${id}">Take 1 off</button>` : '') : ''}
    ${versions ? `<section><h2>Earlier versions</h2><ul class="list empty">${versions}</ul></section>` : ''}</div>`
}

function yearMap(y) {
  const start = d().start
  const months = Array.from({ length: 12 }, (_, m) => {
    const first = `${y}-${String(m + 1).padStart(2, '0')}-01`
    return `<text x="0" y="${m * 11.4 + 7.6}">${fmt(first, { month: 'narrow' })}</text>` + Array.from({ length: +c.monthRange(first)[1].slice(8) }, (_, i) => {
      const x = c.addDays(first, i), level = x > today() || x < start ? 'x' : Math.ceil(dayShare(x) * 4)
      return `<rect class="l${level}${x === today() ? ' now' : ''}" x="${(16 + i * 10).toFixed(1)}" y="${(m * 11.4).toFixed(1)}" width="8.4" height="8.4" rx="2.4"/>`
    }).join('')
  }).join('')
  return `<section><div class="glass yearmap"><svg viewBox="-1 -1 326 136" data-year="${y}" role="img" aria-label="Each day of ${y}, brighter when more of that day’s habits were done">${months}</svg>
    <p class="readout"><span>Tap a day to see it</span><span class="scale">Less${[0, 1, 2, 3, 4].map(l => `<i class="l${l}"></i>`).join('')}More</span></p></div></section>`
}
function readYear(svg, e) {
  const r = svg.getBoundingClientRect(), k = 326 / r.width
  const m = Math.max(0, Math.min(11, Math.floor(((e.clientY - r.top) * k - 1) / 11.4))), first = `${svg.dataset.year}-${String(m + 1).padStart(2, '0')}-01`
  const i = Math.max(0, Math.min(+c.monthRange(first)[1].slice(8) - 1, Math.floor(((e.clientX - r.left) * k - 17) / 10))), x = c.addDays(first, i)
  svg.querySelector('.pick')?.classList.remove('pick')
  svg.querySelectorAll('rect')[c.daysBetween(`${svg.dataset.year}-01-01`, x)].classList.add('pick')
  const hs = daily(x), done = hs.filter(h => c.logged(d(), x, h.id) >= h.perDay).length, tasks = Object.values(d().tasks).filter(t => t.done === x).length
  const past = x <= today() && x >= d().start
  svg.parentElement.querySelector('.readout').innerHTML = `<span>${fmt(x, { weekday: 'short', month: 'short', day: 'numeric' })}${past ? `: ${done} of ${hs.length} habits${tasks ? `, ${tasks} ${tasks === 1 ? 'task' : 'tasks'}` : ''}` : ''}</span>${past ? `<button data-day="${x}">Open</button>` : ''}`
}

const scoredWeeks = () => {
  const out = []
  for (let w = d().scoreFrom; w < c.weekStart(today()); w = c.addDays(w, 7)) out.push({ w, score: c.weekScore(d(), w) })
  return out.filter(x => x.score != null)
}
const average = xs => Math.round(xs.reduce((a, x) => a + x, 0) / xs.length)
let bars = null
function scoreChart(y) {
  const weeks = scoredWeeks().filter(x => weekQuarter(x.w).startsWith(y))
  if (!weeks.length) return ''
  const step = 296 / Math.max(12, weeks.length), wide = step - 2, r = Math.min(4, wide / 2), avg = average(weeks.map(x => x.score)), up = v => 106 - v * .96
  bars = { weeks, step }
  return `<section><h2>Weekly scores</h2><div class="glass scores"><svg viewBox="0 0 326 108" role="img" aria-label="${weeks.length} weekly scores, average ${avg}%, latest ${weeks.at(-1).score}%">
    ${[50, 100].map(v => `<path class="grid-line" d="M0 ${up(v)}H296"/><text x="326" y="${up(v) + 3}">${v}%</text>`).join('')}
    ${weeks.map(({ score }, i) => { const x = i * step, top = Math.min(up(score), 106 - r); return `<path class="bar" d="M${x} 106V${top + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V106Z"/>` }).join('')}
    <path class="base" d="M0 106H296"/></svg><p class="readout"><span>Average ${avg}%</span><span>Tap a week to see it</span></p></div></section>`
}
function readScores(svg, clientX) {
  const box = svg.getBoundingClientRect(), i = Math.max(0, Math.min(bars.weeks.length - 1, Math.floor((clientX - box.left) / box.width * 326 / bars.step))), { w, score } = bars.weeks[i]
  svg.classList.add('on')
  svg.querySelectorAll('.bar').forEach((b, n) => b.classList.toggle('pick', n === i))
  svg.parentElement.querySelector('.readout').innerHTML = `<span>${span(w)}: ${score}%</span><button data-do="week:${w}">Open</button>`
}

const RATINGS = ['On track', 'Drifting', 'Off']
function yearView() {
  const q = c.quarterOf(floorDay()), y = q.slice(0, 4)
  return heading(y, 'Rate each goal once a quarter') + yearMap(y) + scoreChart(y) + AREAS.map(area => {
    const ys = c.list(d().yearly).filter(g => g.area === area).sort((a, b) => a.order - b.order)
    return `<section><h2>${chip(area)}<button data-open="year:new:${area}">Add</button></h2><div class="list">${ys.map(g => {
      const linked = goalsIn(q).filter(x => x.yearly === g.id)
      const done = linked.filter(x => c.progress(d(), x, today()).state === 'done').length
      const past = Object.entries(g.ratings ?? {}).filter(([k]) => k !== q).sort().map(([k, v]) => `${k.slice(5)} ${v.toLowerCase()}`).join(', ')
      return `<div class="goal"><div class="head"><span class="name">${esc(g.title)}</span><button class="more" data-open="year:${g.id}" aria-label="Edit ${esc(g.title)}">${chev(1)}</button></div>
        <small class="meta">${linked.length ? `${done} of ${linked.length} ${q.slice(5)} goals done` : `No ${q.slice(5)} goals linked`}${past ? `. ${past}` : ''}</small>
        ${ratings(g, q)}
        ${g.note ? `<details><summary>Notes</summary>${esc(g.note)}</details>` : ''}</div>`
    }).join('') || '<div class="empty">No goals yet.</div>'}</div></section>`
  }).join('')
}

/* Shell */

const STATUS = { saved: '', saving: '', slow: 'Still saving…', offline: 'Not synced yet, will retry', stale: 'Can’t reach GitHub', key: 'GitHub key stopped working' }
const VIEWS = { today: todayView, week: weekView, quarter: quarterView, year: yearView }
const PAGES = { goal: { view: goalView, has: id => d().goals[id] }, habit: { view: habitView, has: id => d().habits[id] }, bible: { view: bibleView, has: mo => BOOKS[d().bible[mo]?.book] }, wrap: { view: wrapView, has: () => true } }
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
  const [kind, id] = at.page?.split(':') ?? []
  if (kind && !PAGES[kind].has(id)) at.page = null
  return at.page ? PAGES[kind].view(id) : VIEWS[at.view]()
}

const TABS = { today: 'circle-check-big', week: 'calendar-days', quarter: 'target', year: 'mountain' }
nav.innerHTML = '<span class="pill"></span>' + Object.entries(TABS).map(([v, i]) => `<button data-view="${v}">${icon(i)}${v[0].toUpperCase() + v.slice(1)}</button>`).join('')

function paintShell() {
  const root = document.documentElement, hour = new Date().getHours()
  root.dataset.part = hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : 'evening'
  dock.hidden = !!app.querySelector('.setup')
  const title = app.querySelector('h1')?.firstChild.textContent ?? ''
  bar.innerHTML = at.page ? `<button class="glass round" data-do="back" aria-label="Back">${chev(-1)}</button><button class="title" data-do="top">${esc(title)}</button>${at.page.startsWith('wrap') ? '<span class="round"></span>' : `<button class="glass pill-btn" data-open="edit${at.page}">Edit</button>`}` : `<button class="title" data-do="top">${esc(title)}</button>`
  bar.classList.toggle('has-back', !!at.page)
  app.classList.toggle('deep', !!at.page)
  bar.dataset.s = store.status
  paintBar()
  nav.style.setProperty('--i', Object.keys(TABS).indexOf(at.view))
  nav.querySelectorAll('button').forEach(b => b.toggleAttribute('aria-current', b.dataset.view === at.view))
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--page').trim()
}

const paintBar = () => bar.classList.toggle('on', !dock.hidden && scrollY > (at.page ? 70 : 34))
// An app left open overnight must not keep taking check-offs for yesterday.
const newDay = () => {
  if (document.hidden || at.now === today() || held || drag) return
  if (document.activeElement?.matches('#app *')) document.activeElement.blur()
  render()
}
document.addEventListener('visibilitychange', newDay)
addEventListener('pageshow', newDay)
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
const here = () => [at.view, at.day, at.week, at.quarter, at.page].join()
let shown
function render() {
  if (at.now !== today()) { if (at.day === at.now) at.day = today(); at.now = today(); at.week = at.quarter = null }
  app.classList.toggle('wide', at.view === 'week' && !at.page)
  app.classList.remove('enter')
  app.innerHTML = html()
  shown = JSON.stringify(d())
  paintShell()
  sweepRings()
  rollNumbers(app)
  if (here() !== place) app.classList.add('enter')
  place = here()
}

const busy = () => held || drag || (document.activeElement?.matches('#app input:not(.press), #app select'))
listen(() => {
  if (!busy() && (JSON.stringify(d()) !== shown || store.status === 'key' || app.querySelector('.setup') || at.now !== today())) return render()
  bar.dataset.s = store.status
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

// Habits done several times a day or week: a hold adds one and a tap takes one back.
function counter(act) {
  const [kind, id] = act.split(':'), h = kind === 'habit' && c.asOf({ id, ...d().habits[id] }, at.day), of = h && (h.perWeek ?? h.perDay)
  if (!(of > 1)) return null
  const week = c.weekStart(at.day), n = c.logged(d(), at.day, id), total = h.perWeek ? c.weekCount(d(), h, week) : n
  const last = n ? at.day : h.perWeek && c.weekDays(week).findLast(x => editable(x) && c.logged(d(), x, id))
  return { h, of, n, total, last, full: n > 0 && total >= of }
}
function stepBack({ h, of, total, last }) {
  const n = c.logged(d(), last, h.id)
  toast(`${h.title}, ${total - 1} of ${of}${last === at.day ? '' : `. Took off ${fmt(last, { weekday: 'long' })}`}`, change([set('log', last, h.id, n > 1 ? n - 1 : null)]))
}

function check(act) {
  const [kind, id, n] = act.split(':')
  const stamp = at.view === 'today' && (!at.page || kind === 'chapter') && at.day < today() ? at.day : today()
  if (kind === 'habit') {
    const day = at.day, h = c.asOf(d().habits[id], day), n = c.logged(d(), day, id)
    if (h.perWeek === 1) {
      const on = c.weekDays(c.weekStart(day)).filter(x => c.logged(d(), x, id))
      return [on.length ? on.map(x => set('log', x, id, null)) : [set('log', day, id, 1)], on.length ? `${h.title} cleared` : h.title]
    }
    const count = h.perWeek && counter(act)
    if (count && !count.full) return [[set('log', day, id, n + 1)], `${h.title}, ${count.total + 1} of ${count.of}`]
    const of = h.perDay ?? 1
    return n >= of ? [[set('log', day, id, null)], `${h.title} cleared`] : [[set('log', day, id, n + 1)], of > 1 ? `${h.title}, ${n + 1} of ${of}` : h.title]
  }
  if (kind === 'task') { const t = d().tasks[id]; return [[set('tasks', id, 'done', t.done ? null : stamp)], t.done ? 'Marked not done' : 'Task done'] }
  if (kind === 'chapter') {
    const { book } = d().bible[id], ops = c.markChapter(d(), id, n, stamp)
    return [ops, !ops[0].value ? `${book} ${n} not read` : ops[1] ? `Finished ${book}` : `${book} ${n} read`]
  }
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
  if (at.now !== today()) return render()
  release()
  document.activeElement?.blur()
  const r = el.closest('.row, .tile')
  held = { el, row: r, x: e.clientX, y: e.clientY, t: Date.now(), done: false, full: counter(el.dataset.act)?.full }
  if (held.full) return
  r.classList.add('holding')
  const clearing = 'clears' in r.dataset
  r.classList.toggle('clearing', clearing)
  trace(r, x => clearing ? x.back : x.next, `${HOLD_MS}ms linear`)
  held.timer = setTimeout(() => {
    held.done = true
    const closed = doCheck(el.dataset.act)
    // Only the row's contents change here: iOS drops the haptic if the touched switch leaves the page.
    const fresh = document.createElement('div')
    fresh.innerHTML = html()
    r.classList.remove('holding', 'clearing')
    const same = [...fresh.querySelectorAll('.press')].find(x => x.dataset.act === el.dataset.act)
    if (same) r.querySelector('.body').innerHTML = same.closest('.row, .tile').querySelector('.body').innerHTML
    r.classList.add('pop')
    rollNumbers(r)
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
  const { done, el, row, t, x, y, full } = held
  release()
  if (done) return setTimeout(() => { if (!busy()) render() }, 120)
  if (Date.now() - t > 300) return full && toast('All done. Tap to go back one')
  const name = el.closest('.tile')?.querySelector('.label'), box = name?.getBoundingClientRect()
  const what = el.dataset.open ?? (box && x >= box.left && y >= box.top ? name.dataset.open : null)
  const count = counter(el.dataset.act)
  // The wait lets touchend cancel the tap first, so it can't land on the screen that opens.
  if (what) setTimeout(() => open(what), 30)
  else if (count?.last) {
    // Letting this tap through to the switch is what gives the iPhone its tick.
    swallow = false
    stepBack(count)
    trace(row, a => a.back, '.18s ease-out')
    buzz(false)
    setTimeout(() => { if (!busy()) render() }, 200)
  } else toast('Hold to check off')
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
  const row = e.target.closest('[data-swipe]'), el = row ?? (at.view === 'today' && !at.page ? app.querySelector('.slide, .panel') : null)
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
  hours(id, by) {
    if (at.now !== today()) return render()
    // Tapping a button on iPhone leaves the keyboard up, so a typed number has to be saved first.
    document.activeElement?.blur()
    const v = c.addHours(d().log[at.day]?.[id], +by), { title } = d().habits[id]
    act([set('log', at.day, id, v)], v == null ? `${title} cleared` : `${title}, ${v} ${v === 1 ? 'hour' : 'hours'}`)
    app.querySelector(`[data-do="hours:${id}:${by}"]`)?.focus({ preventScroll: true })
  },
  readdone(id) {
    if (at.now !== today()) return render()
    const day = pageDay(), on = c.weekDays(c.weekStart(day)).filter(x => c.logged(d(), x, id)), { title } = d().habits[id]
    act(on.length ? on.map(x => set('log', x, id, null)) : [set('log', day, id, 1)], on.length ? `${title} cleared` : `${title}, done`)
  },
  drop(id) { act([set('tasks', id, 'dropped', true)], 'Dropped') },
  finished(id) { act([set('goals', id, 'done', [today(), c.quarterRange(d().goals[id].quarter)[1]].sort()[0])], 'Goal done') },
  dropgoal(id) { act([set('goals', id, 'dropped', true)], 'Dropped') },
  reopen(id) { act([set('goals', id, 'dropped', null), set('goals', id, 'carriedTo', null)], 'Brought back') },
  carrygoal(id) {
    const { title, area, type, yearly = null, note = '', source, target, quarter } = d().goals[id], to = c.shiftQuarter(quarter, 1), copy = uid()
    const goal = { title, area, type, yearly, note, quarter: to, order: Date.now(), ...(source && { source }), ...(target && { target: type === 'count' ? target - c.progress(d(), { id, ...d().goals[id] }, today()).n : target }) }
    act([set('goals', copy, goal), set('goals', id, 'carriedTo', to), ...c.list(d().tasks).filter(t => t.goal === id && c.isOpen(t)).map(t => set('tasks', t.id, 'goal', copy))], `Moved to ${to.slice(5)}`)
  },
  wrapped(q) {
    at.page = null
    at.view = 'quarter'
    at.quarter = c.shiftQuarter(q, 1)
    act([set('wrapped', q, today())], `${q.slice(5)} wrapped up`)
    scrollTo(0, 0)
  },
  week(w) { at.view = 'week'; at.week = w; render(); scrollTo(0, 0) },
  verdict(id, v) { act([set('goals', id, 'verdict', d().goals[id].verdict === v ? null : v)], 'Saved') },
  less(id) { const last = c.list(d().goals[id].entries).sort((a, b) => a.date < b.date ? 1 : -1)[0]; act([set('goals', id, 'entries', last.id, null)], 'Took 1 off') },
  fold(key) {
    unfolded.has(key) ? unfolded.delete(key) : unfolded.add(key)
    localStorage.setItem('goals.open', JSON.stringify([...unfolded]))
    render()
  },
  back() { history.back() },
  top() { scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }) },
  rate(id, r, q) { act([set('yearly', id, 'ratings', q, d().yearly[id].ratings?.[q] === r ? null : r)], 'Rating saved') },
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
  if (view) { at.view = view; at.day = today(); at.week = at.quarter = at.page = null; render(); scrollTo(0, 0) }
  if (day && at.view === 'today' && !at.page) { if (day !== at.day) goDay(day) }
  else if (day) { at.view = 'today'; at.page = null; at.day = day; render(); scrollTo(0, 0) }
  if (what) open(what)
  if (job) { const [name, ...args] = job.split(':'); DO[name](...args) }
  if (go) {
    const [unit, n] = go.split(':')
    if (unit === 'month') at.month = c.iso(new Date(+at.month.slice(0, 4), +at.month.slice(5) - 1 + +n, 1, 12)).slice(0, 7)
    if (unit === 'week') at.week = c.addDays(at.week, n * 7)
    if (unit === 'quarter') at.quarter = c.shiftQuarter(at.quarter, +n)
    render()
  }
}
app.addEventListener('click', onClick)
dock.addEventListener('click', onClick)
bar.addEventListener('click', onClick)
addEventListener('popstate', e => { if (at.page) travel(null, e.hasUAVisualTransition) })

// The tapped circle grows into the page's big ring, and shrinks back on the way out.
const circle = page => app.querySelector(`[data-open="${page}"]`)?.closest('.row, .tile, .widget, tr')?.querySelector('.disc, .orb, .icon')
function travel(page, plain) {
  const leaving = at.page, from = leaving ? app.querySelector('.dial') : circle(page)
  const grow = from && !plain && !calm.matches && document.startViewTransition
  const swap = () => {
    at.page = page
    if (grow) place = here()
    render()
    scrollTo(0, page ? 0 : at.scroll)
    const to = grow && (page ? app.querySelector('.dial') : circle(leaving))
    if (to) to.style.viewTransitionName = 'ring'
  }
  if (!grow) return swap()
  from.style.viewTransitionName = 'ring'
  const move = document.startViewTransition(swap)
  move.ready.catch(() => {})
  move.finished.catch(() => {}).then(() => app.querySelectorAll('.dial, .disc, .orb, .icon').forEach(x => { x.style.viewTransitionName = '' }))
}
const openPage = page => {
  at.scroll = scrollY
  at.month = today().slice(0, 7)
  history.pushState(null, '')
  travel(page)
}

for (const type of ['pointerdown', 'pointermove']) app.addEventListener(type, e => {
  const chart = e.target.closest('.chart svg'), year = e.target.closest('.yearmap svg'), scores = e.target.closest('.scores svg')
  if (chart) readChart(chart, e.clientX)
  if (scores) readScores(scores, e.clientX)
  if (year && (type === 'pointerdown' || e.buttons)) readYear(year, e)
})
app.addEventListener('pointerout', e => {
  const chart = e.target.closest('.chart svg')
  if (!chart || chart.contains(e.relatedTarget)) return
  chart.classList.remove('on')
  const line = chart.parentElement.querySelector('.readout')
  line.innerHTML = line.dataset.rest
})

// Only the ring and buttons are redrawn, so moving from one page box to the other keeps the keyboard up.
function savePage(el) {
  const id = at.page.split(':')[1], ops = c.setPage(d(), id, c.weekStart(pageDay()), el.dataset.page, el.value === '' ? null : Math.floor(+el.value))
  if (typeof ops === 'string') toast(ops)
  else toast('Saved', change(ops))
  const fresh = document.createElement('div')
  fresh.innerHTML = html()
  for (const [sel, copy] of [['[data-live]', (a, b) => { a.innerHTML = b.innerHTML }], ['[data-page]', (a, b) => { a.value = b.value }]]) {
    const next = fresh.querySelectorAll(sel)
    app.querySelectorAll(sel).forEach((x, i) => copy(x, next[i]))
  }
  rollNumbers(app)
}
app.addEventListener('change', e => {
  if (e.target.dataset.page) return savePage(e.target)
  const id = e.target.dataset.log
  if (!id) return
  const v = parseFloat(e.target.value), [less, more] = e.target.closest('.widget').querySelectorAll('.entry button')
  if (v > 24) { e.target.value = d().log[at.day]?.[id] ?? ''; return toast('A day only has 24 hours') }
  toast('Logged', change([set('log', at.day, id, v >= 0 ? v : null)]))
  less.disabled = !(v >= 0)
  more.disabled = v >= 24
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
    const now = c.weekStart(floorDay()), start = week ?? (at.view === 'week' && !at.page && at.week > now ? at.week : now)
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
  goal(id) { openPage(`goal:${id}`) },
  habit(id) { openPage(`habit:${id}`) },
  bible(mo) { openPage(`bible:${mo}`) },
  wrap(q) { openPage(`wrap:${q}`) },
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
  edithabit(id) {
    const isNew = id === 'new', h = isNew ? { perDay: 1 } : d().habits[id], avg = h.kind === 'avg'
    show(isNew ? 'New habit' : 'Habit', field('title', 'Habit', h.title) + choose('icon', 'Icon', NAMES.map(n => [n, (n[0].toUpperCase() + n.slice(1)).replaceAll('-', ' ')]), isNew ? 'star' : look({ id, ...h }).name) + (avg
      ? (h.unscored ? '' : field('target', `Daily average to hit (${esc(h.unit)})`, h.target, 'number', 'min="1" step="any"'))
      : choose('unit', 'How often', [['day', 'Every day'], ['week', 'Some days each week']], h.perWeek ? 'week' : 'day') + field('times', 'Times per day, or days per week', h.perWeek ?? h.perDay, 'number', 'min="1"')),
    v => {
      if (!v.title) return 'Name the habit first.'
      if (avg) return [set('habits', id, 'title', v.title), set('habits', id, 'icon', v.icon), ...(v.target > 0 && +v.target !== h.target ? [set('habits', id, 'target', +v.target), set('habits', id, 'rules', c.newRules(h, { target: +v.target }, today()))] : [])]
      if (!(+v.times > 0) || (v.unit === 'week' && +v.times > 7)) return 'Use at least 1, and no more than 7 days a week.'
      const freq = { perDay: v.unit === 'day' ? +v.times : null, perWeek: v.unit === 'week' ? +v.times : null }
      if (isNew) return [set('habits', uid(), { title: v.title, icon: v.icon, start: floorDay(), order: Date.now(), ...Object.fromEntries(Object.entries(freq).filter(([, x]) => x)) })]
      return [set('habits', id, 'title', v.title), set('habits', id, 'icon', v.icon), ...(freq.perDay !== (h.perDay ?? null) || freq.perWeek !== (h.perWeek ?? null) ? [...Object.entries(freq).map(([k, x]) => set('habits', id, k, x)), set('habits', id, 'rules', c.newRules(h, freq, today()))] : [])]
    }, { actions: isNew ? '' : '<button type="button" class="danger" data-end>Stop tracking</button>' })
    wire('[data-end]', () => [set('habits', id, 'end', c.addDays(today(), -1))], 'Stopped. Past days are kept')
  },
  prayer(w) {
    const now = d().prayer[w] ?? []
    show('Praying for this week', [0, 1, 2, 3, 4].map(i => field(`p${i}`, `${i + 1}`, now[i])).join(''), v => [set('prayer', w, Object.values(v))])
  },
  newbook(id) {
    const w = c.weekStart(pageDay()), { n } = c.pagesIn(d(), id, w)
    show('New book', `<p>The ${n} ${n === 1 ? 'page' : 'pages'} you’ve read this week still ${n === 1 ? 'counts' : 'count'}.</p>` + field('from', 'Page you’re starting on', '1', 'number', 'min="0" step="1" inputmode="numeric"'),
      v => v.from === '' ? 'Enter a page number.' : c.newBook(d(), id, w, Math.floor(+v.from)), { label: 'Start', done: 'New book started' })
  },
  editbible(mo) {
    const now = d().bible[mo]?.book
    const books = TESTAMENTS.map(([name, list]) => `<optgroup label="${name}">${list.map(b => `<option value="${b}" ${b === now ? 'selected' : ''}>${b} (${BOOKS[b]})</option>`).join('')}</optgroup>`).join('')
    show('Bible book', `<label>${fmt(mo + '-01', { month: 'long' })}, with number of chapters<select class="field" name="book"><option value="">Choose a book</option>${books}</select></label>`, v => v.book ? c.pickBook(d(), mo, v.book) : 'Choose a book first.')
  },
}
function open(what) { const [kind, ...args] = what.split(':'); OPEN[kind](...args) }

render()
sync()
