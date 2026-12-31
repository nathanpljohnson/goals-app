import { applyOps, invert } from './core.js'
import { SITE_KEY } from './key.js'

const REPO = 'nathanpljohnson/goals-data'
const API = location.hostname === 'localhost' ? '/fake-github' : 'https://api.github.com'
const URL_ = `${API}/repos/${REPO}/contents/data.json`
const read = (k, d) => JSON.parse(localStorage.getItem(k) ?? JSON.stringify(d))

// The key also rides in the link after the #, which browsers never send to a server, so the link and the Home Screen icon open without asking.
const keepLink = () => SITE_KEY || history.replaceState(null, '', `#key=${key}`)
let key = SITE_KEY || (localStorage.getItem('goals.key') ?? new URLSearchParams(location.hash.slice(1)).get('key'))
if (key && !SITE_KEY) { localStorage.setItem('goals.key', key); keepLink() }
let base = read('goals.base', null)
let pending = read('goals.pending', [])
let running = null, again = false, timer, lastPut = 0, refused = 0, slow
let onChange = () => {}

export const store = { data: base && applyOps(structuredClone(base), pending), status: pending.length ? 'saving' : 'saved' }
export const hasKey = () => !!key
export const listen = f => { onChange = f }

const encode = o => {
  let s = ''
  for (const b of new TextEncoder().encode(JSON.stringify(o, null, 1))) s += String.fromCharCode(b)
  return btoa(s)
}
const decode = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0))))
const request = (opts = {}) => fetch(URL_, {
  cache: 'no-store', signal: AbortSignal.timeout(15e3), ...opts,
  headers: { Authorization: `Bearer ${key}`, Accept: 'application/vnd.github+json' },
})

// GitHub also answers 403 or 404 when it is briefly overloaded, so a key that has worked gets a few more tries.
function denied(code) {
  if (code !== 403 && code !== 404) return code === 401
  if (++refused < 4) throw new Error(code)
  return true
}
function watch() {
  slow ??= setTimeout(() => {
    slow = null
    if (pending.length && store.status === 'saving') { store.status = 'slow'; onChange() }
  }, 8e3)
}

function settle(status) {
  clearTimeout(slow)
  slow = null
  if (status === 'saved') refused = 0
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
    if (denied(got.status)) return settle('key')
    if (!got.ok) throw new Error(got.status)
    const file = await got.json()
    const latest = decode(file.content)
    const sending = pending.slice()
    if (!sending.length) { base = latest; return settle('saved') }
    const next = applyOps(structuredClone(latest), sending)
    const put = await request({ method: 'PUT', body: JSON.stringify({ message: 'Update', content: encode(next), sha: file.sha }) })
    if (put.status === 409 || put.status === 422) { await new Promise(r => setTimeout(r, 400 * (i + 1))); continue }
    if (denied(put.status)) return settle('key')
    if (!put.ok) throw new Error(put.status)
    lastPut = Date.now()
    refused = 0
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
  })().catch(() => settle(pending.length ? 'offline' : 'stale')).finally(() => { running = null })
  return running
}

export function change(ops) {
  const undo = invert(store.data, ops)
  pending.push(...ops)
  applyOps(store.data, ops)
  localStorage.setItem('goals.pending', JSON.stringify(pending))
  if (store.status !== 'offline') store.status = 'saving'
  watch()
  clearTimeout(timer)
  timer = setTimeout(sync, 1200)
  return undo
}

export async function connect(k) {
  key = k.trim()
  localStorage.setItem('goals.key', key)
  refused = 3
  await sync()
  if (store.status === 'saved') { keepLink(); return true }
  if (store.status === 'key') { localStorage.removeItem('goals.key'); key = null }
  return false
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && !pending.length) return
  clearTimeout(timer)
  sync()
})
addEventListener('online', sync)
if (pending.length) watch()
// GitHub can briefly serve the previous copy right after a save, so polling waits.
setInterval(() => { if (!document.hidden && (pending.length || Date.now() - lastPut > 15e3)) sync() }, 45e3)
