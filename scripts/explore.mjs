// Collect the synths of one song for the Synth explorer: compiled code, the
// usual settings and a few clips from the score. Like preview.mjs, this runs in
// a fresh process because every song has its own Strudel runtime.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { moveSynth } from './synthdef.mjs'

const [, , slug, number] = process.argv
const load = name => readFileSync(join('songs', slug, name), 'utf8')
const files = JSON.parse(load('runtime.json'))
const bridge = load('bridge.js'), runtimeName = bridge.match(/^var (\w+)=/)[1]
const quiet = { ...console, log() {}, info() {}, warn() {} }
const runtime = Function('console', bridge + '\nreturn ' + runtimeName)(quiet)
const compiler = [readFileSync(join('vendor', files.compiler), 'utf8'), load('knobs.js'), readFileSync('studio/knobs.js', 'utf8')].join('\n')
const { tools, plain, lanes } = Function(
  readFileSync(join('vendor', files.compiler), 'utf8') + '\nconst plain = PatchTools;' +
  '\nreturn (() => {' + compiler + '\nreturn { tools: PatchTools, plain, lanes: trackKnobs.lanes } })()')()

// Every song gets its own audio and control buses. They share the kick key on
// bus 16, so that a kick from one song also ducks the others.
const keyIn = 70, keyOut = 72, sum = 74
const audio = bus => bus === 16 ? null : 100 + Number(number) * 40 + bus
const control = bus => 400 + Number(number) * 8 + bus - 28
const round = (value, digits = 4) => Number(value.toFixed(digits))

const score = await runtime.makeScore(load('score.strudel'), runtime.defaults)
const { bar, pickup = 0, setupCount } = score
const read = event => {
  const values = {}
  for (let i = 6; i < event.length; i += 2) values[event[i]] = event[i + 1]
  return values
}
const mixer = read(score.events.slice(0, setupCount).find(event => event[2] === 'ar_mix'))
delete mixer.beat

const played = {}
score.events.forEach((event, index) => {
  if (index < setupCount) return
  const { amp, freq, ...rest } = read(event), length = score.lengths[index] / bar * 4
  const at = (event[0] - pickup) / bar * 4
  if (at >= -.01) (played[event[2]] ||= []).push({ at: Math.max(0, at), length, amp, freq, rest, seconds: score.lengths[index] })
})

// These mixes have many quiet layers. Lift them, so that one of their synths is
// not lost beside a synth from another song.
const lift = { 'les-grandes-marches': 2, 'blue-beings': 1.6 }[slug] || 1

const middle = (list, part = .5) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * part)]
const commonest = list => {
  const counts = new Map()
  for (const value of list) counts.set(value, (counts.get(value) || 0) + 1)
  return [...counts].reduce((best, entry) => entry[1] > best[1] ? entry : best)[0]
}

// Cut the part into clips and keep the four that the song uses most.
function findClips(notes) {
  const longest = middle(notes.map(note => note.length), .75)
  const bars = [2, 4, 8].find(count => longest <= count * 2) || 8
  const windows = new Map()
  const last = Math.floor(Math.max(...notes.map(note => note.at)) / 4) + 1
  for (let first = 0; first < last; first += bars) {
    const inside = notes.filter(note => note.at >= first * 4 - .01 && note.at < (first + bars) * 4 - .01)
      .map(note => ({ ...note, at: Math.max(0, note.at - first * 4) }))
    if (!inside.length) continue
    const shape = list => list.map(note => Math.round(note.at * 24) + ':' + Math.round(note.freq || 0)).join()
    // Halve a clip that repeats itself.
    let size = bars, list = inside
    while (size > 1) {
      const half = list.filter(note => note.at < size * 2 - .01)
      const rest = list.filter(note => note.at >= size * 2 - .01).map(note => ({ ...note, at: note.at - size * 2 }))
      if (shape(half) !== shape(rest) || half.some(note => note.length > size * 2 + .5)) break
      size /= 2
      list = half
    }
    const key = size + '|' + shape(list), found = windows.get(key)
    // A part can fade in or out. Keep its loudest repeat.
    const loud = list.reduce((total, note) => total + note.amp, 0), best = { first, bars: size, notes: list, loud }
    windows.set(key, { ...(found && found.loud >= loud * .999 ? found : best), count: (found?.count || 0) + 1 })
  }
  return [...windows.values()].sort((a, b) => b.count * b.notes.length - a.count * a.notes.length || a.first - b.first)
    .slice(0, 4).sort((a, b) => a.first - b.first)
}

const toMidi = freq => 69 + 12 * Math.log2(freq / 440)
const voices = tools.splitBank(load('synths.js'))
const prefix = slug === 'les-grandes-marches' ? 1 : 2
const synths = []
for (const [name, source] of Object.entries(voices)) {
  if (name === 'ar_mix') continue
  const notes = played[name]
  // Skip voices that the score does not use, and those that only steer its mixer.
  if (!notes || !/\bout\(\s*(8|1\d|2[0-9]|3\d)\b/.test(source.replace(/\bout\(\s*(16|22,\s*\[rise|24,\s*close)/g, ''))) continue
  const patch = tools.compile(name, source)
  const controls = Object.fromEntries(patch.keys.map(key => [key, 1]))
  const id = number + '_' + name
  const bytes = moveSynth(patch.bytes, id, (kind, isAudio, bus) => isAudio ? audio(bus) ?? keyIn : control(bus))
  const full = middle(notes.map(note => note.amp), .9)
  // Lengths follow the tempo. "dur" is a share of the length of the note. "hold"
  // is what remains after the attack and decay, so keep the difference.
  const timing = ['dur', 'hold', 'bhold'].filter(key => key in controls)
  for (const note of notes) {
    for (const [key, value] of Object.entries(note.rest)) {
      const kept = key === 'dur' ? value / note.seconds : timing.includes(key) ? value - note.seconds : value
      note.rest[key] = round(kept, key === 'dur' ? 2 : 4)
    }
  }
  const base = {}
  for (const key of new Set(notes.flatMap(note => Object.keys(note.rest)))) {
    const values = notes.map(note => note.rest[key]).filter(value => value !== undefined)
    if (values.length === notes.length) base[key] = commonest(values)
  }
  const ranges = {}
  for (const key of ['cut', 'accent', 'bite', 'bend', 'sweep', 'send', 'dec', 'pan', 'vowel']) {
    const values = notes.map(note => note.rest[key]).filter(value => value !== undefined)
    if (!(key in controls) || !values.length) continue
    const low = Math.min(...values), high = Math.max(...values)
    ranges[key] = key === 'cut' ? [round(Math.max(80, low / 2), 0), round(Math.min(16000, high * 2), 0)] :
      key === 'pan' ? [-1, 1] : key === 'bend' && slug !== 'bleed-the-303' ? [-12, 12] :
      key === 'dec' ? [.01, round(Math.max(.2, high * 1.5), 2)] : key === 'vowel' ? [0, 4] : [0, round(Math.max(1, high), 2)]
  }
  const fallback = Number(source.match(/\bfreq\s*:\s*([\d.]+)/)?.[1])
  const pack = ({ at, length, amp, freq = fallback, rest }) => {
    const pitch = freq ? toMidi(freq) : 60
    const extra = Object.fromEntries(Object.entries(rest).filter(([key, value]) => value !== base[key]))
    const fine = round(pitch - Math.round(pitch), 2)
    if (fine) extra.fine = fine
    return [round(at), Math.round(pitch), round(length), round(Math.min(1.5, amp / full), 3), extra]
  }
  const found = findClips(notes)
  synths.push({
    id, key: slug + '/' + name, name: name.slice(prefix).replace(/^./, letter => letter.toUpperCase()),
    lane: Math.max(0, lanes.findIndex(([names]) => names.includes(name))),
    pitched: Boolean(fallback), timing: timing.filter(key => source.includes('p.' + key)), full: round(full * lift, 5), base, ranges,
    knobs: patch.keys.filter(key => key.startsWith('k_') && key !== 'k_on').map(key => key.slice(2)),
    length: round(commonest(notes.map(note => round(note.length)))),
    clips: found.map(({ first, bars, notes }) => ({ first: first + 1, bars, notes: notes.map(pack) })),
    code: bytes.toString('base64')
  })
}

const mix = plain.compile('ar_mix', voices.ar_mix)
const mixName = number + '_mix'
const mixBytes = moveSynth(mix.bytes, mixName, (kind, isAudio, bus) => {
  if (!isAudio) return control(bus)
  return kind === 'Out' ? sum : audio(bus) ?? keyOut
})

// Track names and colors, from the studio.
const list = load('studio.js').match(/const tracks=\[([\s\S]*?)\]\.map/)[1]
const tracks = [...list.matchAll(/\[\s*['"]([^'"]+)['"]\s*,\s*['"](#[0-9a-f]{6})['"]/g)].map(match => [match[1], match[2]])
const page = load('studio.html')
process.stdout.write(JSON.stringify({
  slug, title: page.match(/<title>(.*?) · /)[1].replaceAll('&amp;', '&'), bpm: Math.round(240 / bar), tracks,
  mixer: { id: mixName, values: mixer, code: mixBytes.toString('base64') }, synths
}))
