// Local preview with a stand-in for GitHub. Changes live in memory and vanish on restart.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'

const root = import.meta.dirname
let content = await readFile(process.argv[2] ?? join(root, '../goals-data/data.json'), 'base64')
let sha = 1
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname
  const json = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (path.startsWith('/fake-github/')) {
    if (req.headers.authorization !== 'Bearer preview') return json(401, {})
    if (req.method === 'GET') return json(200, { content, sha: String(sha) })
    let body = ''
    for await (const x of req) body += x
    body = JSON.parse(body)
    if (body.sha !== String(sha)) return json(409, {})
    content = body.content
    return json(200, { content: { sha: String(++sha) } })
  }
  try {
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (file.includes('..')) throw 0
    const bytes = await readFile(join(root, file))
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'cache-control': 'no-store' }).end(bytes)
  } catch { res.writeHead(404).end() }
}).listen(4173, '127.0.0.1')
