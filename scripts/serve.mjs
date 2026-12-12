import { createReadStream, realpathSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, sep } from 'node:path'
import { pipeline } from 'node:stream'

const root = realpathSync(join(import.meta.dirname, '..', 'dist'))
const port = Number(process.env.PORT ?? 4173)
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
  '.woff2': 'font/woff2'
}

const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
  }

  let file, stats
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    const name = decodeURIComponent(url.pathname)
    file = realpathSync(join(root, name, name.endsWith('/') ? 'index.html' : ''))
    if (!file.startsWith(root + sep)) return res.writeHead(404).end()
    stats = statSync(file)
    if (stats.isDirectory() && !url.pathname.endsWith('/')) {
      const location = '/' + url.pathname.replace(/^\/+/, '') + '/' + url.search
      return res.writeHead(301, { Location: location }).end()
    }
    if (!stats.isFile()) return res.writeHead(404).end()
  } catch {
    return res.writeHead(404).end()
  }

  res.writeHead(200, {
    'Cache-Control': 'no-store',
    'Content-Length': stats.size,
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff'
  })
  if (req.method === 'HEAD') return res.end()
  pipeline(createReadStream(file), res, () => {})
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Strudel Sessions · http://127.0.0.1:${server.address().port}/`)
})
