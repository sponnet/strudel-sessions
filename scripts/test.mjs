import './test-clip-export.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { testSession } from './test-session.mjs'
import { songs } from './songs.mjs'

process.chdir(join(import.meta.dirname, '..'))
const read = file => readFileSync(file, 'utf8')

// The exported studios have a fixed data format. Check the browser inputs,
// including the compiler that the live editor copies into its worker.
async function checkStudio(slug) {
  const song = file => read('songs/' + slug + '/' + file)
  const dist = file => 'dist/' + slug + '/' + file
  const files = JSON.parse(song('runtime.json'))
  const engine = read('vendor/' + files.engine)
  const online = read(dist('index.html'))
  const check = (ok, detail) => assert(ok, slug + ' · ' + detail)

  for (const name of ['bridge.js', 'art.svg']) {
    const data = readFileSync(dist(name))
    check(data.length && data.equals(readFileSync('songs/' + slug + '/' + name)), name)
  }
  check(online.includes('href="../"'), 'missing home link')
  check(online.includes('href="../assets/icon.svg"'), 'missing icon')
  check(!/<a\b[^>]*\sdownload\b|data:audio\/mpeg|source\.zip/i.test(online), 'unexpected download in the studio')
  check(!/<audio\b|\.mp3\b|\bbounce\b/.test(online), 'prerecorded playback in studio')
  check(online.includes('src="./bridge.js"'), 'missing bridge')
  check(online.includes('src="../assets/' + files.engine + '"'), 'missing audio engine')
  check(read('dist/assets/' + files.engine) === engine, 'engine differs from source')

  const scoreText = song('score.strudel').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const synths = song('synths.js')
  const clips = read('studio/clips.js')
  const compiler = [read('vendor/' + files.compiler), song('knobs.js'), read('studio/knobs.js')].join('\n')
  const preview = online.match(/<script[^>]+id="trackPreview">([\s\S]*?)<\/script>/)?.[1]
  check(preview, 'missing track preview')
  check(!/@@[A-Z]+@@/.test(online), 'unresolved template field')
  check(online.includes('>' + scoreText + '</textarea>'), 'score differs from source')
  check(online.includes('id="voice-bank">' + synths + '</script>'), 'synth bank differs from source')
  check(online.includes('id="patch-compiler">' + compiler + '</script>'), 'compiler must be inline')
  check(online.includes(song('studio.js')), 'missing studio controls')
  check(['sync', 'midi', 'clips', 'clip-export', 'session'].every(name => online.includes(read('studio/' + name + '.js'))), 'missing MIDI or session controls')
  check(online.includes(read('vendor/' + files.bank)), 'missing synth bank loader')

  // Compile every synth, including any optional voices for older scores.
  const { PatchTools: tools, trackKnobs: { lanes }, liveKnobs: { knobs, mapEvents, laneOf, controlsOf }, indexClips, createClipPlayer } =
    Function(compiler + '\n' + clips + '\nreturn { PatchTools, trackKnobs, liveKnobs, indexClips, createClipPlayer }')()
  const voices = tools.splitBank(synths)
  // The homepage has no track knobs, so it compiles the synths as written.
  const plain = Function(read('vendor/' + files.compiler) + '\nreturn PatchTools')()
  const keys = {}, compiled = {}
  for (const [name, code] of Object.entries(voices)) {
    const patch = tools.compile(name, code)
    check(patch.bytes.length > 0, 'empty synth ' + name)
    keys[name] = patch.keys
    compiled[name] = plain.compile(name, code).bytes
  }

  // Every track needs working knobs, and every knob needs a synth that uses it.
  check(lanes.length === song('studio.js').match(/const tracks=\[([\s\S]*?)\]\.map/)[1].match(/#[0-9a-f]{6}/g).length, 'knobs and tracks differ')
  for (const [name] of Object.entries(voices)) {
    check(name === 'ar_mix' || lanes.some(([names, , fixed = []]) => names.includes(name) || fixed.includes(name)), name + ' has no track')
  }
  for (const { lane, type, control } of knobs) {
    for (const name of lanes[lane][0]) check(voices[name], 'unknown synth ' + name + ' in the knobs')
    check(lanes[lane][0].some(name => keys[name].includes('k_' + type)), 'unused knob ' + type + ' on track ' + lane)
    check(keys.ar_mix.includes(control), 'the mixer does not write ' + control)
  }
  const [duration, bar, notes, pickup = 0] = JSON.parse(preview)
  check(duration > 0 && bar > 0 && notes.length > 0, 'empty preview')
  let previous = 0
  for (const [start, voice, span, frequency, level] of notes) {
    check(Object.hasOwn(voices, voice), 'unknown instrument ' + voice)
    check([start, span, frequency, level].every(Number.isFinite), 'invalid event for ' + voice)
    check(previous <= start && start < duration && span > 0, 'invalid timing at ' + start)
    previous = start
  }
  const score = { setupCount: 0, bar, lengths: notes.map(note => note[2]),
    events: notes.map(([start, voice, , freq]) => [start, '/s_new', voice, 1, 0, 101, 'freq', freq]) }
  for (const event of mapEvents(score, {}).events) {
    const links = event.slice(8)
    const fixed = lanes.some(([, , names = []]) => names.includes(event[2]))
    check(links.includes('k_level') !== fixed, 'wrong level knob for ' + event[2])
    for (let i = 0; i < links.length; i += 2) {
      const knob = knobs.find(k => 'c' + k.bus === links[i + 1])
      check('k_' + knob?.type === links[i] && lanes[knob.lane][0].includes(event[2]), 'wrong knob for ' + event[2])
    }
  }

  // Launch every row once. The clips must contain every note after the pickup.
  const session = indexClips({ ...score, pickup }, laneOf, lanes.length, controlsOf)
  const player = createClipPlayer(lanes.length, controlsOf)
  const isNote = event => event[1] === '/s_new'
  let played = 0
  for (let start = 0; start < session.bars; start++) {
    player.lanes.forEach((lane, i) => { lane.queued = session.has(i, start, 1) ? { start, length: 1 } : null })
    const at = 10 + start * bar, { events } = player.nextBar(session, at)
    check(events.every((event, i) => !i || events[i - 1][0] <= event[0]), 'clip events are out of order')
    check(events.every(event => event[0] >= at - .01 && event[0] < at + bar + .001), 'clip event outside its bar')
    played += events.filter(isNote).length
    const resumed = player.lanes.flatMap((_, i) => session.carried(i, start))
    played -= resumed.length
  }
  check(played === notes.filter(note => note[0] >= pickup - .01).length, 'clips lose notes')

  // A clip loops, keeps playing while another track changes, and stops on the bar.
  const full = session.lanes.findIndex(lane => lane.bars.filter(Boolean).length > 8)
  const start = session.lanes[full].bars.findIndex((notes, i) => notes && session.lanes[full].bars[i + 1])
  const onsets = result => result.events.filter(isNote).map(event => event[0].toFixed(3)).join()
  player.reset()
  player.lanes[full].queued = { start, length: 2 }
  const passes = [0, 1, 2, 3].map(i => player.nextBar(session, i * bar))
  const shifted = i => passes[i].events.filter(isNote).map(event => (event[0] - i * bar).toFixed(3)).join()
  check(onsets(passes[0]) && shifted(0) === shifted(2) && shifted(1) === shifted(3), 'clip does not loop')
  player.lanes[full].queued = null
  check(!onsets(player.nextBar(session, 4 * bar)), 'clip does not stop')
  player.lanes[full].queued = { start, length: 2, once: true }
  const once = [5, 6, 7, 8].map(i => player.nextBar(session, i * bar))
  check(onsets(once[0]) && onsets(once[1]) && !onsets(once[2]) && !onsets(once[3]) && once[2].changed.includes(full), 'clip does not play once')


  // With blocks of 4 bars, a clip starts at once after silence. Others wait for the next block.
  const other = session.lanes.findIndex((_, i) => i !== full && session.has(i, 0, session.bars))
  player.reset()
  player.lanes[full].queued = { start, length: 4 }
  const blocks = Array.from({ length: 9 }, (_, i) => {
    if (i === 1) player.lanes[other].queued = { start, length: 4 }
    if (i === 5) player.lanes[full].queued = null
    return player.nextBar(session, i * bar, 4)
  })
  check(blocks.map(block => block.step).join('') === '012301230', 'wrong place in the block')
  check(blocks.map(block => block.changed.length).join('') === '100010001', 'changes do not wait for the block')

  await testSession(slug, compiled, duration, notes)
  console.log(slug + ' · ' + Object.keys(voices).length + ' synths · ' + notes.length + ' events')
}

// MIDI clock: 96 even pulses for each bar, starting on the next downbeat.
const createPulses = Function(read('studio/sync.js') + '\nreturn createPulses')()
for (const [from, start] of [[0, .5], [.5, .5], [-2, -1.5], [.6, 2.5], [4.4999, 4.5], [6.5, 6.5]]) {
  const pulses = createPulses(from, .5, 2)
  const sent = [...pulses.until(start + 1), ...pulses.until(start + 1), ...pulses.until(start + 3.999)]
  assert.equal(pulses.start, start, 'MIDI clock starts off the bar')
  assert.equal(sent.length, 192, 'MIDI clock loses or repeats pulses')
  assert(sent.every(({ at }, i) => Math.abs(at - start - i * 2 / 96) < 1e-9), 'uneven MIDI clock')
  assert.deepEqual(sent.flatMap((pulse, i) => pulse.downbeat ? [i] : []), [0, 96])
}

const files = readdirSync('dist', { recursive: true })
assert(!files.some(file => /\.(mp3|wav|m4a|ogg|flac)$/i.test(file)), 'Unexpected audio file')
const pages = files.filter(file => /\.(html|zip)$/.test(file))
assert.deepEqual(pages.sort(), ['index.html', ...Object.keys(songs).map(slug => join(slug, 'index.html'))].sort())
const home = read('dist/index.html')
assert(!/Download HTML|offline|<audio|\.mp3/i.test(home + read('dist/player.js') + read('dist/live.js')), 'outdated homepage text')
const engine = home.match(/data-engine="\.\/(assets\/engine-[a-f0-9]+\.js)"/)?.[1]
assert(engine && read('dist/' + engine).includes('globalThis.makeSonic'))
for (const name of ['styles.css', 'player.js', 'assets/icon.svg']) {
  assert(home.includes('"./' + name + '"') && read('dist/' + name).length, 'Missing ' + name)
}
for (const slug of Object.keys(songs)) {
  assert(home.includes('href="./' + slug + '/"'), 'Missing studio link for ' + slug)
  assert(home.includes('src="./' + slug + '/art.svg"'), 'Missing cover for ' + slug)
  await checkStudio(slug)
}
console.log(`Verified the homepage, ${Object.keys(songs).length} studio routes, live synths and playback assets.`)
