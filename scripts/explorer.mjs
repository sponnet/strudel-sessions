// Build the Synth explorer: every synth of every song on one page.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { songs } from './songs.mjs'
import { moveSynth } from './synthdef.mjs'

const read = file => readFileSync(file, 'utf8')
export const trackCount = 8
// One control bus for each knob of each track.
export const knobTypes = ['cut', 'res', 'decay', 'accent', 'bite', 'send', 'level']
const knobBus = 500

function shared(id, source, busFor) {
  const { compiler } = JSON.parse(read('songs/bleed-the-303/runtime.json'))
  const tools = Function(read('vendor/' + compiler) + '\nreturn PatchTools')()
  return { id, code: moveSynth(tools.compile('ar_mix', source).bytes, id, busFor).toString('base64') }
}

export function buildExplorer(back) {
  const collected = Object.keys(songs).map((slug, number) => JSON.parse(execFileSync(process.execPath,
    ['scripts/explore.mjs', slug, String(number)], { encoding: 'utf8', maxBuffer: 64e6 })))

  // Two kicks at once must not duck a mixer by more than it can handle.
  const key = shared('key', 'synth("ar_mix",{on:1},p=>{const k=min(1,input(16,1));out(0,[k,k])})',
    kind => kind === 'In' ? 70 : 72)
  // The master adds the songs together and writes the knobs to their buses.
  const knobs = Array.from({ length: trackCount }, (_, track) => knobTypes.map((_, i) => 'k' + (track * knobTypes.length + i))).flat()
  const writes = Array.from({ length: Math.ceil(knobs.length / 8) }, (_, i) =>
    'replaceKR(' + i * 8 + ',[' + knobs.slice(i * 8, i * 8 + 8).map(name => 'smoother(p.' + name + ',.02)') + ']);')
  const master = shared('master', 'synth("ar_mix",{level:.8,' + knobs.map(name => name + ':1') + '},p=>{' + writes.join('') +
    'out(0,limiter(input(60)*smoother(p.level),.9,.005))})',
  (kind, isAudio, bus) => !isAudio ? knobBus + bus : kind === 'In' ? 74 : 0)

  const data = { trackCount, knobTypes, knobBus, key, master, songs: collected }
  const { engine } = JSON.parse(read('songs/bleed-the-303/runtime.json'))
  mkdirSync('dist/explorer', { recursive: true })
  writeFileSync('dist/explorer/synths.json', JSON.stringify(data))
  writeFileSync('dist/explorer/style.css', ['studio/midi.css', 'studio/session.css', 'explorer/style.css'].map(read).join('\n'))
  writeFileSync('dist/explorer/explorer.js', ['studio/clips.js', 'studio/apc.js', 'explorer/model.js', 'explorer/engine.js',
    'explorer/editor.js', 'explorer/app.js'].map(read).join('\n'))
  writeFileSync('dist/explorer/index.html', read('explorer/index.html')
    .replace('@@BACK@@', () => back).replace('@@ENGINE@@', () => '../assets/' + engine))
  console.log('explorer · ' + collected.reduce((count, song) => count + song.synths.length, 0) + ' synths')
}
