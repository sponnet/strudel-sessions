import assert from 'node:assert/strict'
import { songs } from './songs.mjs'

const origin = new URL(process.argv[2] || 'http://127.0.0.1:4173/')
const visited = new Map()

async function check(url, type, text = false) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) })
  assert.equal(response.status, 200, url.href + ' returned ' + response.status)
  const mime = response.headers.get('content-type') || ''
  assert.match(mime, type, url.href + ' returned ' + mime)
  if (text) return response.text()
  await response.body.cancel()
}

function asset(path, page, type) {
  const url = new URL(path, page)
  assert.equal(url.origin, origin.origin)
  if (!visited.has(url.href)) visited.set(url.href, check(url, type))
  return visited.get(url.href)
}

const home = await check(origin, /^text\/html/, true)
const engine = home.match(/data-engine="([^"]+)"/)?.[1]
assert(engine && !/<audio|\.mp3/i.test(home), 'Expected the live homepage')
await Promise.all([
  asset(engine, origin, /javascript/),
  asset('./player.js', origin, /javascript/),
  asset('./live.js', origin, /javascript/),
  asset('./styles.css', origin, /^text\/css/),
  asset('./assets/icon.svg', origin, /^image\/svg/),
  asset('./explorer/', origin, /^text\/html/),
  asset('./explorer/explorer.js', origin, /javascript/),
  asset('./explorer/style.css', origin, /^text\/css/),
  asset('./explorer/synths.json', origin, /^application\/json/),
  ...Object.keys(songs).map(async slug => {
    const route = './' + slug + '/'
    assert(home.includes('href="' + route + '"'), 'Missing studio ' + slug)
    const page = new URL(route, origin)
    const [html, worker] = await Promise.all([
      check(page, /^text\/html/, true),
      check(new URL('session.js', page), /javascript/, true)
    ])
    assert(html.includes('href="../"') && html.includes('id="voice-bank"'), 'Missing studio controls at ' + page)
    assert(!/<audio|\.mp3/i.test(html), 'Stale studio at ' + page)
    const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1])
    assert(scripts.includes('./bridge.js') && scripts.some(path => path.startsWith('../assets/engine-')))
    const imports = [...worker.split('\n')[0].matchAll(/'([^']+\.js)'/g)].map(match => match[1])
    assert(imports.includes('../prepare.js') && imports.includes('./bridge.js') &&
      imports.some(path => path.startsWith('../assets/compiler-')), 'Missing worker dependency at ' + page)
    await Promise.all([
      ...[...scripts, ...imports].map(path => asset(path, page, /javascript/)),
      asset('art.svg', page, /^image\/svg/)
    ])
    console.log('Verified', page.href, 'including the studio and live score worker.')
  })
])
