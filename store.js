import { applyOps, invert } from './core.js'

const REPO = 'nathanpljohnson/goals-data'
const API = location.hostname === 'localhost' ? '/fake-github' : 'https://api.github.com'
const URL_ = `${API}/repos/${REPO}/contents/data.json`
const read = (k, d) => JSON.parse(localStorage.getItem(k) ?? JSON.stringify(d))

let key = localStorage.getItem('goals.key')
let base = read('goals.base', null)
let pending = read('goals.pending', [])
let running = null, again = false, timer, lastPut = 0
let onChange = () => {}

export const store = { data: base && applyOps(structuredClone(base), pending), status: 'saved' }
export const hasKey = () => !!key
export const listen = f => { onChange = f }

const encode = o => {
  let s = ''
  for (const b of new TextEncoder().encode(JSON.stringify(o, null, 1))) s += String.fromCharCode(b)
  return btoa(s)
}
const decode = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0))))
const request = (opts = {}) => fetch(URL_, {
  cache: 'no-store', ...opts,
  headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json' },
})

function settle(status) {
  localStorage.setItem('goals.pending', JSON.stringify(pending))
  if (base) {
    localStorage.setItem('goals.base', JSON.stringify(base))
    store.data = applyOps(structuredClone(base), pending)
  }
  store.status = status
  onChange()
}

async function once() {
  for (let i = 0; i < 5; i++) {
    const got = await request()
    if ([401, 403, 404].includes(got.status)) return settle('key')
    if (!got.ok) throw new Error(got.status)
    const file = await got.json()
    const latest = decode(file.content)
    const sending = pending.slice()
    if (!sending.length) { base = latest; return settle('saved') }
    const next = applyOps(structuredClone(latest), sending)
    const put = await request({ method: 'PUT', body: JSON.stringify({ message: 'Update', content: encode(next), sha: file.sha }) })
    if (put.status === 409 || put.status === 422) { await new Promise(r => setTimeout(r, 400 * (i + 1))); continue }
    if ([401, 403, 404].includes(put.status)) return settle('key')
    if (!put.ok) throw new Error(put.status)
    lastPut = Date.now()
    base = next
    pending = pending.slice(sending.length)
    return settle(pending.length ? 'saving' : 'saved')
  }
  throw new Error('conflict')
}

export function sync() {
  if (!key) return
  if (running) { again = true; return running }
  running = (async () => {
    do { again = false; await once() } while (again || (pending.length && store.status !== 'key'))
  })().catch(() => settle('offline')).finally(() => { running = null })
  return running
}

export function change(ops) {
  const undo = invert(store.data, ops)
  pending.push(...ops)
  applyOps(store.data, ops)
  localStorage.setItem('goals.pending', JSON.stringify(pending))
  store.status = 'saving'
  clearTimeout(timer)
  timer = setTimeout(sync, 1200)
  return undo
}

export async function connect(k) {
  key = k.trim()
  localStorage.setItem('goals.key', key)
  await sync()
  if (store.status === 'saved') return true
  if (store.status === 'key') { localStorage.removeItem('goals.key'); key = null }
  return false
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && !pending.length) return
  clearTimeout(timer)
  sync()
})
addEventListener('online', sync)
// GitHub can briefly serve the previous copy right after a save, so polling waits.
setInterval(() => { if (!document.hidden && (pending.length || Date.now() - lastPut > 15e3)) sync() }, 45e3)
