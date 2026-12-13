import { buildExplorer } from './explorer.mjs'
import { buildHome } from './home.mjs'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { songs } from './songs.mjs'

process.chdir(join(import.meta.dirname, '..'))

const read = file => readFileSync(file, 'utf8')
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const back = `<a class="all-sessions" href="../">
  <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
    <path d="M17 10H3m6-6-6 6 6 6"/>
  </svg>All sessions</a>`
const navigation = `
.top{gap:20px}
.all-sessions{display:inline-flex;align-items:center;gap:8px;color:var(--ink);font:600 14px/1.5 system-ui;text-decoration:none;padding-block:6px;white-space:nowrap}
.all-sessions svg{color:var(--acid)}
.top .engine{margin-left:auto}
.top .all-sessions + .badge{border-left:1px solid var(--line);padding-left:20px}
@media(max-width:680px){.top .all-sessions + .badge{display:none}.top .engine{max-width:52%}}
`

function buildSong(slug) {
  const src = join('songs', slug)
  const dest = join('dist', slug)
  const part = name => read(join(src, name))
  const runtime = JSON.parse(part('runtime.json'))
  const template = part('studio.html')
  const theme = part('style.css') + navigation + read('studio/midi.css') + read('studio/session.css')
  const synths = part('synths.js')
  // Keep the knobs with the compiler. Its worker needs them for live edits.
  const compiler = [read(join('vendor', runtime.compiler)), part('knobs.js'), read('studio/knobs.js')].join('\n')
  const bank = read(join('vendor', runtime.bank))
  const studio = part('studio.js')
  const source = part('score.strudel')
  const score = escape(source)
  const art = part('art.svg')
  const preview = execFileSync(process.execPath, ['scripts/preview.mjs', src], { encoding: 'utf8' })
  const [, , notes] = JSON.parse(preview)
  const engine = join('vendor', runtime.engine)
  mkdirSync(dest, { recursive: true })
  cpSync(engine, join('dist', 'assets', runtime.engine))
  for (const file of ['bridge.js', 'art.svg']) {
    cpSync(join(src, file), join(dest, file))
  }

  // The homepage evaluates each Strudel scope in its own worker, using the
  // same arrangement, mixer defaults and JavaScript instruments as this studio.
  const scope = part('bridge.js').match(/^var (\w+)=/)[1]
  cpSync(join('vendor', runtime.compiler), join('dist', 'assets', runtime.compiler))
  const worker = [
    "importScripts('../prepare.js', './bridge.js', '../assets/" + runtime.compiler + "')",
    'prepare(' + scope + ', PatchTools, ' + JSON.stringify(source) + ', ' + JSON.stringify(synths) + ')'
  ].join('\n')
  writeFileSync(join(dest, 'session.js'), worker)

  // The synth compiler is also read as text by a worker. It must remain inline.
  const scripts = [
    '<script src="../assets/' + runtime.engine + '"></script>',
    '<script src="./bridge.js"></script>',
    '<script type="text/plain" id="voice-bank">' + synths + '</script>',
    '<script id="patch-compiler">' + compiler + '</script>',
    '<script>' + bank + '</script>',
    '<script type="application/json" id="trackPreview">' + preview + '</script>',
    '<script>' + studio + '</script>',
    '<script>' + ['midi', 'clips', 'apc', 'session'].map(name => read('studio/' + name + '.js')).join('\n') + '</script>'
  ].join('\n')
  const values = { ART: art, BACK: back, SCORE: score, STYLE: theme, SCRIPTS: scripts }
  const html = template.replace(/@@([A-Z]+)@@/g, (_, key) => {
    if (!(key in values)) throw Error('Unknown template field ' + key)
    return values[key]
  })
  if (html.split('</script>').length !== 9) throw Error(slug + ' has an unexpected closing script tag')
  writeFileSync(join(dest, 'index.html'), html)
  console.log(slug + ' · ' + notes.length + ' scheduled notes')
}

rmSync('dist', { recursive: true, force: true })
cpSync('site', 'dist', { recursive: true })
mkdirSync('dist/assets', { recursive: true })
for (const slug of Object.keys(songs)) buildSong(slug)
buildExplorer(back)
buildHome()
