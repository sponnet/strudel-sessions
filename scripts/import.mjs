// Optional importer for a new studio export. Builds use the tracked files only.
// npm run import -- [song-slug] [--from /path/to/outputs]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'
import { songs } from './songs.mjs'

const { values, positionals } = parseArgs({
  allowPositionals: true, options: { from: { type: 'string', default: '../outputs' } }
})
const folder = resolve(values.from)
process.chdir(join(import.meta.dirname, '..'))
const selected = positionals.length ? positionals : Object.keys(songs).filter(slug => songs[slug])
mkdirSync('vendor', { recursive: true })

// Some pages use slightly different engines. Only share byte-identical files.
function vendor(name, text) {
  const digest = createHash('sha256').update(text).digest('hex').slice(0, 12)
  const file = name + '-' + digest + '.js'
  writeFileSync(join('vendor', file), text)
  return file
}

for (const slug of selected) {
  if (!Object.hasOwn(songs, slug)) throw Error('Unknown song ' + slug)
  if (!songs[slug]) throw Error('Edit the native studio directly in songs/' + slug)
  const base = join(folder, songs[slug])
  let page = readFileSync(base + '.html', 'utf8')
  function extract(pattern, replacement) {
    const found = page.match(pattern)
    if (!found) throw Error(slug + ' is missing ' + pattern)
    page = page.replace(pattern, () => replacement)
    return found[1]
  }

  const tags = [...page.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)]
  if (tags.length !== 7 || !tags[2][1].includes('voice-bank') ||
      !tags[3][1].includes('patch-compiler') || !tags[5][1].includes('trackPreview')) {
    throw Error('Unexpected script layout in ' + base + '.html')
  }
  const [engine, bridge, synths, compiler, bank] = tags.map(m => m[2])
  const engineFiles = {
    engine: vendor('engine', engine),
    compiler: vendor('compiler', compiler),
    bank: vendor('bank', bank)
  }
  page = page.slice(0, tags[0].index) + '@@SCRIPTS@@\n</body>\n</html>\n'
  extract(/<style>([\s\S]*?)<\/style>/, '<style>@@STYLE@@</style>')
  let art = extract(/(<svg class="art"[^>]*>[\s\S]*?<\/svg>)/, '@@ART@@')
  if (!art.includes('xmlns=')) art = art.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
  const score = readFileSync(base + '.strudel', 'utf8')
  const embedded = page.match(/<textarea id="code"[^>]*>([\s\S]*?)<\/textarea>/)?.[1]
  const decoded = embedded?.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'").replaceAll('&amp;', '&')
  if (score !== decoded) throw Error(slug + ' score and studio disagree')
  page = page.replace(/(<textarea id="code"[^>]*>)[\s\S]*?<\/textarea>/, '$1@@SCORE@@</textarea>')
    .replace(/<link rel="icon"[^>]*>/, '')
    .replace('<title>', '<link rel="icon" href="../assets/icon.svg">\n<title>')
    .replace('<div class="row top">', '<div class="row top">\n@@BACK@@')
    .replace(/<div id="warning"[^\n]*/, '<div id="warning" role="alert" hidden><div id="issue"></div><div>Press Play to retry. If playback still fails, reload the page.</div></div>')
    .replace(/(<a href="https:\/\/github.com\/samaaron\/supersonic">[^<]+<\/a>)[\s\S]*?<\/footer>/,
      '$1</span>\n</footer>')
  if (!page.includes('@@BACK@@') || !page.includes('id="issue"') || page.includes('<audio')) throw Error('Incomplete studio for ' + slug)
  const dir = join('songs', slug)
  mkdirSync(dir, { recursive: true })
  for (const [file, content] of Object.entries({
    // Keep the site's live-only transport controls and styles.
    'studio.html': page, 'art.svg': art, 'bridge.js': bridge,
    'score.strudel': score, 'synths.js': synths,
    'runtime.json': JSON.stringify(engineFiles, null, 2) + '\n'
  })) writeFileSync(join(dir, file), content)
  console.log('Imported', slug)
}
