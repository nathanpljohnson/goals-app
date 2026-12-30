import * as c from './core.js'
import { store, change, sync, connect, hasKey, listen } from './store.js'

const HOLD_MS = 550
const app = document.getElementById('app')
const dialog = document.getElementById('dialog')
const toastEl = document.getElementById('toast')
const forced = location.hostname === 'localhost' && new URLSearchParams(location.search).get('today')
const today = () => forced || c.iso(new Date())
const wide = () => innerWidth >= 960

const at = { view: wide() ? 'week' : 'today', day: today(), week: null, quarter: null, now: today() }
const d = () => store.data
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`)
const uid = () => crypto.randomUUID().slice(0, 8)
const fmt = (s, o) => c.parse(s).toLocaleDateString('en-US', o)
const short = s => fmt(s, { month: 'short', day: 'numeric' })
const span = w => `${short(w)} – ${short(c.addDays(w, 6))}`
const isSunday = () => c.parse(today()).getDay() === 0
const floorDay = () => today() < d().start ? d().start : today()
const planWeek = () => c.weekStart(c.addDays(floorDay(), isSunday() ? 1 : 0))
const goalsIn = q => c.list(d().goals).filter(g => g.quarter === q).sort((a, b) => a.order - b.order)
const AREAS = ['Work', 'Personal', 'Money', 'Spiritual']

/* Pieces */

const chev = dir => `<svg class="chev" viewBox="0 0 11 18" aria-hidden="true"><path d="${dir < 0 ? 'M9 2 2 9l7 7' : 'm2 2 7 7-7 7'}"/></svg>`
const disc = (n, of) => {
  const full = n >= of
  const arc = !full && n > 0 ? `<circle class="arc" cx="14" cy="14" r="12" pathLength="100" stroke-dasharray="${n / of * 100} 100"/>` : ''
  const num = !full && of > 1 ? `<text x="14" y="14.5">${n || ''}</text>` : ''
  return `<svg class="disc${full ? ' full' : ''}" viewBox="0 0 28 28" aria-hidden="true"><circle class="track" cx="14" cy="14" r="12"/>${arc}${num}<circle class="dot" cx="14" cy="14" r="13"/><path class="mark" d="m8.5 14.5 3.8 3.8 7.4-8"/></svg>`
}
const row = ({ act, open, n, of, name, sub, meta, late, off }) => `<li class="row${off ? ' off' : ''}${act ? '' : ' fixed'}">
  ${act ? `<input type="checkbox" switch class="press" data-act="${act}" ${open ? `data-open="${open}"` : ''} ${n >= of ? 'checked' : ''} aria-label="${esc(name)}${of > 1 ? `, ${n} of ${of}` : ''}">` : ''}
  <div class="body">${of ? disc(n, of) : ''}<span class="name">${esc(name)}${sub ? `<small>${sub}</small>` : ''}</span>${meta ? `<span class="meta${late ? ' late' : ''}">${esc(meta)}</span>` : ''}</div>
  ${open ? `<button class="more${act ? '' : ' all'}" data-open="${open}" aria-label="Edit ${esc(name)}">${chev(1)}</button>` : ''}</li>`
const group = (title, rows, extra = '') => `<section><h2>${title}${extra}</h2><ul class="list">${rows}</ul></section>`
const heading = (title, sub, step) => `<header><h1>${title}<span class="sub">${sub}</span></h1>
  <button class="step" data-go="${step}:-1" aria-label="Previous ${step}">${chev(-1)}</button><button class="step" data-go="${step}:1" aria-label="Next ${step}">${chev(1)}</button></header>`

/* Today */

const editable = day => day <= today() && c.daysBetween(day, today()) <= 7

function habitRow(h) {
  const can = editable(at.day)
  const wk = c.weekStart(at.day)
  let n = c.logged(d(), at.day, h.id), of = h.perDay ?? 1, meta = ''
  if (h.perWeek === 1) { n = Math.min(c.weekCount(d(), h, wk), 1); meta = 'this week' }
  else if (h.perWeek) meta = `${c.weekCount(d(), h, wk)} of ${h.perWeek} this week`
  else if (of > 1) meta = `${n} of ${of}`
  return row({ act: can && `habit:${h.id}`, n, of, name: h.title, meta })
}

function taskRow(t) {
  const g = d().goals[t.goal]
  const state = t.movedTo ? `Moved to ${short(t.movedTo)}` : t.dropped ? 'Dropped' : ''
  const sub = [g && esc(g.title), t.adds > 0 && !t.done && `adds ${t.adds}`].filter(Boolean).join(', ')
  return row({ act: !state && `task:${t.id}`, open: `task:${t.id}`, n: t.done ? 1 : 0, of: state ? 0 : 1, name: t.title, sub, off: !!state, meta: state || (t.day && fmt(t.day, { weekday: 'short' })) })
}

function todayView() {
  const day = at.day, wk = c.weekStart(day)
  const title = day === today() ? 'Today' : fmt(day, { weekday: 'long' })
  let out = heading(title, fmt(day, { weekday: day === today() ? 'long' : undefined, month: 'long', day: 'numeric' }), 'day')
  if (day < d().start) return out + `<div class="panel"><strong>Your plan starts ${fmt(d().start, { weekday: 'long', month: 'long', day: 'numeric' })}</strong><p>Until then, look over Q1 and line up tasks for the first week.</p><button class="btn main" data-view="quarter">Look over Q1</button></div>`
  if (day === today() && day >= d().scoreFrom && c.daysBetween(c.lastActive(d()), day) >= 7)
    return out + `<div class="panel"><strong>Pick up from today</strong><p>Nothing from the time away is waiting for you. Unfinished tasks from past weeks get dropped, and your goals stay as they are.</p><button class="btn main" data-do="restart">Start fresh</button></div>`

  const habits = c.habitsIn(d(), wk).filter(h => c.isActive(h, day))
  const tap = habits.filter(h => h.kind !== 'avg'), typed = habits.filter(h => h.kind === 'avg')
  const doneCount = tap.filter(h => h.perWeek === 1 ? c.weekCount(d(), h, wk) : c.logged(d(), day, h.id) >= (h.perDay ?? 1)).length
  if (day === today() && isSunday()) out += `<section><button class="btn main" data-do="plan">Plan next week</button></section>`
  out += group('Habits', tap.map(habitRow).join(''), `<span>${doneCount} of ${tap.length}</span>`)
  out += group('Log', typed.map(h => `<li class="row plain"><div class="body"><label class="name" for="log-${h.id}">${esc(h.title)}</label><input class="num" id="log-${h.id}" data-log="${h.id}" type="number" inputmode="decimal" min="0" step="any" value="${d().log[day]?.[h.id] ?? ''}" ${editable(day) ? '' : 'disabled'}><span class="meta">${esc(h.unit)}</span></div></li>`).join(''))
  const tasks = c.tasksIn(d(), wk).filter(t => !t.movedTo && !t.dropped)
  const mine = tasks.filter(t => t.day === day), rest = tasks.filter(t => t.day !== day)
  if (mine.length) out += group('Planned for this day', mine.map(taskRow).join(''))
  out += group('This week', rest.map(taskRow).join('') || (mine.length ? '<li class="empty">Everything else is planned for this day.</li>' : '<li class="empty">No tasks yet.</li>'), '<button data-view="week">Open week</button>')
  const prayers = (d().prayer[wk] ?? []).filter(Boolean)
  out += group('Praying for', prayers.map(p => `<li class="row plain"><div class="body"><span class="name">${esc(p)}</span></div></li>`).join('') || '<li class="empty">Pick 5 things for this week.</li>', `<button data-open="prayer:${wk}">Edit</button>`)
  const mo = day.slice(0, 7), book = d().bible[mo]
  out += group('Bible book this month', book?.book ? row({ act: `bible:${mo}`, open: `bible:${mo}`, n: book.done ? 1 : 0, of: 1, name: book.book, meta: book.done ? 'Finished' : '' }) : `<li class="empty">None chosen for ${fmt(day, { month: 'long' })}.</li>`, book?.book ? '' : `<button data-open="bible:${mo}">Choose</button>`)
  return out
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
    return `<tr><th scope="row"><button data-open="habit:${h.id}">${esc(h.title)}</button></th>${cells}<td>${sum}</td></tr>`
  }).join('')
  return `<section><h2>Habits<button data-open="habit:new">Add</button></h2><div class="list"><table class="grid"><thead><tr><th></th>${head}<th></th></tr></thead><tbody>${rows}</tbody></table></div></section>`
}

const goalOptions = (q, chosen) => AREAS.map(a => {
  const opts = goalsIn(q).filter(g => g.area === a).map(g => `<option value="${g.id}" ${g.id === chosen ? 'selected' : ''}>${esc(g.title)}</option>`).join('')
  return opts && `<optgroup label="${a}">${opts}</optgroup>`
}).join('')
// A week that straddles two quarters belongs to the one its Thursday falls in.
const weekQuarter = w => c.quarterOf(c.addDays(w, 3))

let draftGoal = ''
function weekView() {
  const w = at.week, q = weekQuarter(w)
  const tasks = c.tasksIn(d(), w), live = tasks.filter(t => !t.movedTo && !t.dropped)
  const score = w < c.weekStart(today()) ? c.weekScore(d(), w) : null
  const lastScore = c.weekScore(d(), c.addDays(w, -7))
  const sub = score != null ? `Score ${score}%` : w <= c.weekStart(today()) && lastScore != null ? `Last week ${lastScore}%` : w === c.weekStart(today()) ? 'This week' : 'Upcoming'
  let out = heading(span(w), sub, 'week')

  if (w === planWeek()) {
    const left = c.list(d().tasks).filter(t => t.week < w && c.isOpen(t)).sort((a, b) => a.at - b.at)
    if (left.length) out += group('Unfinished', left.map(t => `<li class="row plain"><div class="body"><span class="name">${esc(t.title)}${t.carries ? `<small>Moved ${t.carries === 1 ? 'once' : `${t.carries} times`} already</small>` : ''}</span><span class="acts"><button data-do="carry:${t.id}">Carry</button><button data-open="later:${t.id}">Later</button><button data-do="drop:${t.id}">Drop</button></span></div></li>`).join(''))
  }
  const editableWeek = w >= c.weekStart(today())
  const form = editableWeek ? `<li><form class="add" data-form="task"><input name="title" placeholder="Add a task" aria-label="Task" autocomplete="off"><select name="goal" aria-label="Goal"><option value="">Choose a goal</option><option value="none">No goal</option>${goalOptions(q, draftGoal)}</select><button class="btn">Add</button><p class="err" role="alert"></p></form></li>` : ''
  out += group('Tasks', (tasks.map(taskRow).join('') || (editableWeek ? '' : '<li class="empty">No tasks this week.</li>')) + form, live.length ? `<span>${live.filter(t => t.done).length} of ${live.length}</span>` : '')
  if (w === planWeek()) {
    const behind = goalsIn(q).map(g => [g, c.progress(d(), g, today())]).filter(([, p]) => p.state === 'behind')
    if (behind.length) out += group('Behind pace', behind.map(([g, p]) => `<li class="row plain"><div class="body"><span class="name">${esc(g.title)}<small class="late">${p.text}</small></span><span class="acts"><button data-do="taskfor:${g.id}">Add task</button></span></div></li>`).join(''))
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
  const sub = [g.target ? `<span class="${p.state === 'behind' ? 'late' : ''}">${p.text}</span>` : '', !g.yearly ? 'No yearly goal' : '', line].filter(Boolean).join(line && g.yearly ? '' : ' ')
  const act = g.type !== 'judge' && g.source !== 'bible' && `goal:${g.id}`
  return row({ act, open: `goal:${g.id}`, n: g.target ? p.n : p.state === 'done' ? 1 : 0, of: g.target ?? 1, name: g.title, sub, meta: g.target ? '' : p.state === 'behind' ? p.text : due || (g.type === 'judge' ? p.text : ''), late: p.state === 'behind' })
}

function quarterView() {
  const q = at.quarter, [a, b] = c.quarterRange(q), len = c.daysBetween(a, b) + 1
  const n = c.daysBetween(a, today()) + 1
  const when = n < 1 ? `Starts in ${1 - n} ${n === 0 ? 'day' : 'days'}` : n > len ? 'Finished' : `Day ${n} of ${len}`
  return heading(`${q.slice(5)} ${q.slice(0, 4)}`, `${short(a)} – ${short(b)}. ${when}`, 'quarter') + AREAS.map(area => {
    const gs = goalsIn(q).filter(g => g.area === area)
    const done = gs.filter(g => c.progress(d(), g, today()).state === 'done').length
    return group(area, gs.map(goalRow).join('') || '<li class="empty">No goals yet.</li>', `<span>${gs.length ? `${done} of ${gs.length}` : ''}</span><button style="margin-left:0" data-open="goal:new:${area}">Add</button>`)
  }).join('')
}

const RATINGS = ['On track', 'Drifting', 'Off']
function yearView() {
  const q = c.quarterOf(floorDay()), y = q.slice(0, 4)
  return `<header><h1>${y}<span class="sub">Rate each goal once a quarter</span></h1></header>` + AREAS.map(area => {
    const ys = c.list(d().yearly).filter(g => g.area === area).sort((a, b) => a.order - b.order)
    return `<section><h2>${area}<button data-open="year:new:${area}">Add</button></h2><div class="list">${ys.map(g => {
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

const STATUS = { saved: 'Saved', saving: 'Saving', offline: 'Not saved yet, will retry', key: 'GitHub key stopped working' }
const VIEWS = { today: todayView, week: weekView, quarter: quarterView, year: yearView }
const KEY_LINK = 'https://github.com/settings/personal-access-tokens/new?name=Goals+app&description=Reads+and+saves+my+goals&expires_in=none&contents=write'

function setupView(error = '') {
  return `<div class="setup"><h1>Connect this device</h1><p>You do this once per device. The key lets the app open your private goals.</p>
    <ol><li><a href="${KEY_LINK}" target="_blank" rel="noopener">Create a key on GitHub</a></li><li>Under repository access, pick “Only select repositories” and choose goals-data.</li><li>Generate it, copy it, and paste it here.</li></ol>
    <form data-form="key"><input class="field" name="key" type="password" placeholder="Paste key" aria-label="GitHub key" autocomplete="off"><button class="btn main">Connect</button><p class="err" role="alert">${error}</p></form></div>`
}

function html() {
  if (!d() || !hasKey() || store.status === 'key') return setupView(d() && store.status === 'key' ? 'The saved key stopped working. Paste a new one. Anything unsaved is still on this device.' : '')
  at.week ??= c.weekStart(floorDay())
  at.quarter ??= c.quarterOf(floorDay())
  const dark = document.documentElement.dataset.theme === 'dark'
  return `<div class="top"><nav>${Object.keys(VIEWS).map(v => `<button data-view="${v}" ${at.view === v ? 'aria-current="page"' : ''}>${v[0].toUpperCase() + v.slice(1)}</button>`).join('')}</nav>
    <div class="bar"><span id="status" class="${store.status === 'offline' ? 'bad' : ''}">${STATUS[store.status]}</span><button data-do="theme">${dark ? 'Light mode' : 'Dark mode'}</button></div></div>${VIEWS[at.view]()}`
}

let shown
function render() {
  if (at.now !== today()) { if (at.day === at.now) at.day = today(); at.now = today(); at.week = at.quarter = null }
  app.className = at.view === 'week' ? 'wide' : ''
  app.innerHTML = html()
  shown = JSON.stringify(d())
}

const busy = () => held || (document.activeElement?.matches('#app input:not(.press), #app select'))
listen(() => {
  if (!busy() && (JSON.stringify(d()) !== shown || store.status === 'key' || at.now !== today())) return render()
  const s = document.getElementById('status')
  if (s) s.textContent = STATUS[store.status]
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
function doCheck(act) { const [ops, text] = check(act); toast(text, change(ops)) }

function buzz() {
  if (navigator.vibrate) navigator.vibrate(12)
  else document.getElementById('tick').click()
}

let held = null, swallow = false, lastPointer = 0
const release = () => { held?.row.classList.remove('holding'); clearTimeout(held?.timer); held = null }

app.addEventListener('pointerdown', e => {
  const el = e.target.closest('.press')
  if (!el || e.button) return
  release()
  document.activeElement?.blur()
  const r = el.closest('.row')
  held = { el, row: r, x: e.clientX, y: e.clientY, t: Date.now(), done: false }
  r.classList.add('holding')
  held.timer = setTimeout(() => {
    held.done = true
    doCheck(el.dataset.act)
    // Only the row's contents change here: iOS drops the haptic if the touched switch leaves the page.
    const i = [...app.querySelectorAll('.press')].indexOf(el)
    const fresh = document.createElement('div')
    fresh.innerHTML = html()
    r.classList.remove('holding')
    r.querySelector('.body').innerHTML = fresh.querySelectorAll('.press')[i].closest('.row').querySelector('.body').innerHTML
    buzz()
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
  if (el.dataset.open) open(el.dataset.open)
  else toast('Hold to check off')
})
app.addEventListener('touchend', e => { if (swallow && e.target.closest('.press')) e.preventDefault() }, { passive: false })
app.addEventListener('contextmenu', e => { if (e.target.closest('.press')) e.preventDefault() })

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
  carry(id) {
    if ((d().tasks[id].carries ?? 0) >= 2) return open(`again:${id}`)
    act(moveTask(id, planWeek()), 'Carried over')
  },
  drop(id) { act([set('tasks', id, 'dropped', true)], 'Dropped') },
  taskfor(id) { draftGoal = id; render(); const f = app.querySelector('[data-form=task] input'); f.focus(); f.scrollIntoView({ block: 'center' }) },
  rate(id, r) { const q = c.quarterOf(floorDay()); act([set('yearly', id, 'ratings', q, d().yearly[id].ratings?.[q] === r ? null : r)], 'Rating saved') },
}

app.addEventListener('click', e => {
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
  if (view) { at.view = view; at.day = today(); at.week = at.quarter = null; draftGoal = ''; render(); scrollTo(0, 0) }
  if (day) { at.view = 'today'; at.day = day; render(); scrollTo(0, 0) }
  if (what) open(what)
  if (job) { const [name, ...args] = job.split(':'); DO[name](...args) }
  if (go) {
    const [unit, n] = go.split(':')
    if (unit === 'day') at.day = c.addDays(at.day, +n)
    if (unit === 'week') at.week = c.addDays(at.week, n * 7)
    if (unit === 'quarter') at.quarter = c.shiftQuarter(at.quarter, +n)
    render()
  }
})

app.addEventListener('change', e => {
  const id = e.target.dataset.log
  if (!id) return
  const v = parseFloat(e.target.value)
  toast('Logged', change([set('log', at.day, id, v >= 0 ? v : null)]))
})

app.addEventListener('submit', async e => {
  e.preventDefault()
  const form = e.target, v = Object.fromEntries(new FormData(form)), err = form.querySelector('.err')
  if (form.dataset.form === 'key') {
    if (!v.key.trim()) { err.textContent = 'Paste your key first.'; return }
    err.textContent = 'Connecting…'
    const ok = await connect(v.key)
    if (ok) return render()
    const now = app.querySelector('.err')
    if (now) now.textContent = store.status === 'key' ? 'GitHub did not accept that key for goals-data. Check that it has access to that repository.' : 'Could not reach GitHub. Check your connection and try again.'
    return
  }
  if (!v.title.trim()) { err.textContent = 'Name the task first.'; return }
  if (!v.goal) { err.textContent = 'Choose a goal, or pick “No goal”.'; return }
  const g = d().goals[v.goal]
  draftGoal = ''
  act([set('tasks', uid(), { title: v.title.trim(), goal: g ? v.goal : null, adds: g?.target && !g.source ? 1 : 0, week: at.week, at: Date.now() })], 'Task added')
  app.querySelector('[data-form=task] input').focus()
})

/* Dialogs */

const field = (name, label, value = '', type = 'text', attrs = '') => `<label>${label}<input class="field" name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`
const area = (name, label, value = '') => `<label>${label}<textarea class="field" name="${name}" rows="3">${esc(value)}</textarea></label>`
const choose = (name, label, options, value) => `<label>${label}<select class="field" name="${name}">${options.map(([k, t]) => `<option value="${esc(k)}" ${k === (value ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`

function show(title, body, save, extra = '', label = 'Save') {
  dialog.innerHTML = `<h2>${title}</h2><form method="dialog">${body}<p class="err" role="alert"></p><div class="foot">${extra}<button type="button" class="btn" data-close>Cancel</button><button class="btn main">${label}</button></div></form>`
  dialog.querySelector('form').onsubmit = e => {
    e.preventDefault()
    const v = Object.fromEntries([...new FormData(e.target)].map(([k, x]) => [k, x.trim()]))
    const result = save(v)
    if (typeof result === 'string') { dialog.querySelector('.err').textContent = result; return }
    dialog.close()
    if (result) act(result, 'Saved')
  }
  dialog.showModal()
}
const wire = (sel, ops, text) => { const b = dialog.querySelector(sel); if (b) b.onclick = () => { dialog.close(); act(ops(), text) } }
dialog.addEventListener('click', e => { if (e.target === dialog || e.target.closest('[data-close]')) dialog.close() })

const TYPES = [['once', 'Do it once'], ['count', 'Reach a number'], ['monthly', 'A number each month'], ['judge', 'Judge at quarter end']]
const VERDICTS = [['', 'Not judged yet'], ['Met', 'Met'], ['Partly', 'Partly'], ['Missed', 'Missed']]

const OPEN = {
  task(id) {
    const t = d().tasks[id], q = weekQuarter(t.week)
    show('Task', field('title', 'Task', t.title) +
      `<label>Goal<select class="field" name="goal"><option value="">No goal</option>${goalOptions(q, t.goal)}</select></label>` +
      choose('day', 'Day', [['', 'Any day'], ...c.weekDays(t.week).map(x => [x, fmt(x, { weekday: 'long' })])], t.day) +
      field('adds', 'Adds to the goal’s number when done', t.adds ?? 0, 'number', 'min="0"') + area('note', 'Notes', t.note),
    v => {
      if (!v.title) return 'Name the task first.'
      return Object.entries({ title: v.title, goal: v.goal || null, day: v.day || null, adds: +v.adds || 0, note: v.note }).map(([k, x]) => set('tasks', id, k, x))
    }, `<button type="button" class="btn" data-del>Delete</button>${t.dropped ? '<button type="button" class="btn" data-back>Restore</button>' : c.isOpen(t) ? '<button type="button" class="btn" data-drop>Drop</button>' : ''}`)
    wire('[data-del]', () => [set('tasks', id, null)], 'Deleted')
    wire('[data-drop]', () => [set('tasks', id, 'dropped', true)], 'Dropped')
    wire('[data-back]', () => [set('tasks', id, 'dropped', null)], 'Restored')
  },
  later(id) {
    const weeks = [1, 2, 3, 4, 5, 6, 7, 8].map(n => c.addDays(planWeek(), n * 7))
    show('Move to a later week', choose('week', 'Week', weeks.map(w => [w, span(w)])), v => moveTask(id, v.week), '', 'Move')
  },
  again(id) {
    show('Do you still want this?', `<p>${esc(d().tasks[id].title)} has already moved twice.</p>`, () => moveTask(id, planWeek()), '<button type="button" class="btn" data-drop>Drop it</button>', 'Keep it')
    wire('[data-drop]', () => [set('tasks', id, 'dropped', true)], 'Dropped')
  },
  goal(id, areaName) {
    const isNew = id === 'new', g = isNew ? { type: 'once', area: areaName, quarter: at.quarter } : d().goals[id]
    const yearly = c.list(d().yearly).filter(y => y.area === g.area).map(y => [y.id, y.title])
    const past = (g.history ?? []).slice().reverse().map(h => `<li>Until ${short(h.date)}: ${esc(h.title)}${h.target ? `, target ${h.target}` : ''}${h.due ? `, due ${short(h.due)}` : ''}${h.reason ? `. ${esc(h.reason)}` : ''}</li>`).join('')
    const entries = c.list(g.entries ?? {}).sort((a, b) => a.date < b.date ? 1 : -1)
    show(isNew ? `New ${at.quarter.slice(5)} goal` : 'Quarterly goal',
      field('title', 'Goal', g.title) + (g.type === 'judge' && !isNew ? choose('verdict', 'How did it go?', VERDICTS, g.verdict) : '') +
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
      if ('verdict' in v) ops.push(set('goals', id, 'verdict', v.verdict || null))
      if (['title', 'type', 'target', 'due'].some(k => (g[k] ?? null) !== next[k]))
        ops.push(set('goals', id, 'history', [...(g.history ?? []), { date: today(), title: g.title, type: g.type, target: g.target ?? null, due: g.due ?? null, reason: v.reason }]))
      return ops
    }, isNew ? '' : `<button type="button" class="btn" data-del>Delete</button>${entries.length ? '<button type="button" class="btn" data-less>Take 1 off</button>' : ''}`)
    if (past) dialog.querySelector('form').insertAdjacentHTML('beforeend', `<div class="past">Earlier versions<ul>${past}</ul></div>`)
    wire('[data-del]', () => [set('goals', id, null)], 'Deleted')
    wire('[data-less]', () => [set('goals', id, 'entries', entries[0].id, null)], 'Took 1 off')
  },
  year(id, areaName) {
    const isNew = id === 'new', g = isNew ? {} : d().yearly[id]
    show(isNew ? 'New yearly goal' : 'Yearly goal', field('title', 'Goal', g.title) + area('note', 'Notes', g.note), v => {
      if (!v.title) return 'Name the goal first.'
      return isNew ? [set('yearly', uid(), { ...v, area: areaName, order: Date.now(), ratings: {} })] : [set('yearly', id, 'title', v.title), set('yearly', id, 'note', v.note)]
    }, isNew ? '' : '<button type="button" class="btn" data-del>Delete</button>')
    wire('[data-del]', () => [set('yearly', id, null), ...c.list(d().goals).filter(x => x.yearly === id).map(x => set('goals', x.id, 'yearly', null))], 'Deleted')
  },
  habit(id) {
    const isNew = id === 'new', h = isNew ? { perDay: 1 } : d().habits[id], avg = h.kind === 'avg'
    show(isNew ? 'New habit' : 'Habit', field('title', 'Habit', h.title) + (avg
      ? (h.unscored ? '' : field('target', `Daily average to hit (${esc(h.unit)})`, h.target, 'number', 'min="1" step="any"'))
      : choose('unit', 'How often', [['day', 'Every day'], ['week', 'Some days each week']], h.perWeek ? 'week' : 'day') + field('times', 'Times per day, or days per week', h.perWeek ?? h.perDay, 'number', 'min="1"')),
    v => {
      if (!v.title) return 'Name the habit first.'
      if (avg) return [set('habits', id, 'title', v.title), ...(v.target > 0 ? [set('habits', id, 'target', +v.target)] : [])]
      if (!(+v.times > 0) || (v.unit === 'week' && +v.times > 7)) return 'Use at least 1, and no more than 7 days a week.'
      const freq = { perDay: v.unit === 'day' ? +v.times : null, perWeek: v.unit === 'week' ? +v.times : null }
      if (isNew) return [set('habits', uid(), { title: v.title, start: floorDay(), order: Date.now(), ...Object.fromEntries(Object.entries(freq).filter(([, x]) => x)) })]
      return [set('habits', id, 'title', v.title), ...Object.entries(freq).map(([k, x]) => set('habits', id, k, x))]
    }, isNew ? '' : '<button type="button" class="btn" data-end>Stop tracking</button>')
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
