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
  check(['midi', 'clips', 'apc', 'session'].every(name => online.includes(read('studio/' + name + '.js'))), 'missing MIDI or session controls')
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

// The Synth explorer plays synths from several songs on one engine.
async function checkExplorer() {
  const data = JSON.parse(read('dist/explorer/synths.json'))
  const page = read('dist/explorer/index.html'), code = read('dist/explorer/explorer.js')
  assert(!/@@[A-Z]+@@/.test(page) && page.includes('href="../"'), 'explorer page is incomplete')
  assert(read('dist/explorer/' + page.match(/href="\.\/([^"]+\.css)"/)[1]).length)
  assert.deepEqual(data.songs.map(song => song.slug), Object.keys(songs))
  const { indexVoices, newTrack, swapVoice, newNote, noteEvent, layOutTrack, readProject, createClipPlayer } = Function(
    read('explorer/model.js') + read('studio/clips.js') +
    '\nreturn { indexVoices, newTrack, swapVoice, newNote, noteEvent, layOutTrack, readProject, createClipPlayer }')()
  assert(code.includes(read('explorer/model.js')))
  const voices = indexVoices(data)

  // Read the compiled code: its name, controls and the buses it uses.
  const inspect = text => {
    const bytes = Buffer.from(text, 'base64')
    let at = 10
    const int = () => bytes.readInt32BE((at += 4) - 4)
    const string = () => { const size = bytes[at++]; return bytes.toString('latin1', at, at += size) }
    const name = string(), constants = Array.from({ length: int() }, () => bytes.readFloatBE((at += 4) - 4))
    const values = int()
    at += 4 * values
    const controls = Array.from({ length: int() }, () => { const key = string(); at += 4; return key })
    const buses = []
    for (let i = int(); i--;) {
      const kind = string(), rate = bytes[at++], inputs = int(), outputs = int()
      at += 2
      const first = inputs ? [int(), int()] : []
      at += 8 * Math.max(0, inputs - 1) + outputs
      if (['In', 'Out', 'ReplaceOut'].includes(kind)) buses.push([kind, rate, constants[first[1]]])
    }
    assert.equal(at + 2, bytes.length, name + ' has a damaged definition')
    return { name, controls, buses }
  }
  const songOf = new Map()
  const claim = (song, rate, bus) => {
    const key = rate + ':' + bus
    assert.equal(songOf.get(key) ?? song, song, 'two songs share bus ' + key)
    songOf.set(key, song)
  }
  data.songs.forEach((song, number) => {
    const mixer = inspect(song.mixer.code), read = new Set()
    assert.equal(mixer.name, song.mixer.id)
    for (const key of Object.keys(song.mixer.values)) assert(mixer.controls.includes(key), key)
    for (const [kind, rate, bus] of mixer.buses) {
      if (kind === 'In') read.add(bus)
      if (bus === 72 || bus === 74) continue
      assert(bus >= 100, 'mixer of ' + song.title + ' uses bus ' + bus)
      claim(number, rate, bus)
    }
    assert(song.synths.length > 5 && mixer.buses.some(([kind, , bus]) => kind === 'Out' && bus === 74))
    for (const synth of song.synths) {
      const { name, controls, buses } = inspect(synth.code)
      assert.equal(name, synth.id)
      for (const [kind, rate, bus] of buses) {
        if (bus === 70) continue
        claim(number, rate, bus)
        assert(kind !== 'Out' || read.has(bus), synth.key + ' is not in the mix')
      }
      const voice = voices.get(synth.key), track = newTrack(voice)
      assert(synth.clips.length && synth.clips.every(clip => clip.notes.length), synth.key + ' has no clip')
      for (const clip of track.clips.filter(Boolean)) for (const note of clip.notes) {
        assert(note.at >= 0 && note.at < clip.bars * 4 && note.length > 0, synth.key + ' has a note outside its clip')
        const event = noteEvent(voice, note, .5)
        for (let i = 6; i < event.length; i += 2) {
          assert(controls.includes(event[i]) && Number.isFinite(event[i + 1]), synth.key + ' has no control ' + event[i])
        }
      }
    }
  })
  const master = inspect(data.master.code)
  assert.equal(master.controls.length, data.trackCount * data.knobTypes.length + 1)

  // At the tempo of its song, the first clip must repeat the notes of the score.
  const acid = voices.get('bleed-the-303/aracid'), song = data.songs[acid.song], beat = 60 / song.bpm
  const value = (event, key) => event[event.indexOf(key, 6) + 1]
  const track = newTrack(acid), [, , notes] = JSON.parse(read('dist/bleed-the-303/index.html').match(/id="trackPreview">([\s\S]*?)<\/script>/)[1])
  const { first, bars } = acid.clips[0], bar = beat * 4
  const pickup = 60 / song.bpm
  const original = notes.filter(([at, name]) => name === 'aracid' && at > pickup + (first - 1) * bar - .01 && at < pickup + (first - 1 + bars) * bar - .01)
  assert.equal(track.clips[0].notes.length, original.length)
  track.clips[0].notes.forEach((note, i) => {
    assert(Math.abs(value(noteEvent(acid, note, beat), 'freq') - original[i][3]) < .3, 'wrong pitch')
    assert(Math.abs(note.at * beat - (original[i][0] - pickup - (first - 1) * bar)) < .002, 'wrong time')
  })

  // Slots do not run into each other, and a clip loops after its own length.
  const laid = { bar, lanes: [layOutTrack(track, acid, beat, [])], carried: () => [] }
  const player = createClipPlayer(1, () => [])
  const count = slot => track.clips[slot].notes.length
  player.lanes[0].queued = { start: 8, length: track.clips[1].bars }
  let played = 0
  for (let i = 0; i < track.clips[1].bars * 2; i++) played += player.nextBar(laid, i * bar).events.filter(event => event[1] === '/s_new').length
  assert.equal(played, count(1) * 2)

  // Another synth keeps the notes. Damaged or old data does not break the page.
  const before = track.clips.map(clip => clip?.notes.map(note => [note.at, note.pitch]))
  swapVoice(track, voices.get('blue-beings/bbpluck'))
  assert.deepEqual(track.clips.map(clip => clip?.notes.map(note => [note.at, note.pitch])), before)
  assert.equal(newNote({ bars: 1, notes: [] }, acid, 1, 40, .25).pitch, 40)
  const project = { bpm: 130, block: 2, tracks: [track, null, { synth: 'none', clips: [] }] }
  const restored = readProject(JSON.stringify(project), voices, data.trackCount)
  assert.deepEqual(restored.tracks[0], JSON.parse(JSON.stringify(track)))
  assert(restored.bpm === 130 && restored.tracks.length === data.trackCount && restored.tracks[2] === null)
  for (const text of [null, '', '{}', '[1', '{"tracks":[{"synth":"blue-beings/bbpluck","clips":[{"bars":3}]}]}']) {
    assert.equal(readProject(text, voices, data.trackCount).tracks.length, data.trackCount)
  }
  // Launch, stop and launch again on a clock that only moves between the ticks.
  let now = 5, stream, tick
  const sonic = { mode: 'worklet', time: () => now, set() {}, stop: async () => {}, play: async score => { stream = score.events } }
  const work = { bpm: 120, block: 1, tracks: [newTrack(acid), ...Array(data.trackCount - 1).fill(null)] }
  const playback = Function('setInterval', 'makeSonic', 'AudioContext',
    ['explorer/model.js', 'studio/clips.js', 'explorer/engine.js'].map(read).join('\n') + '\nreturn createPlayback')(
    callback => { tick = callback }, async () => sonic, class {})(data, voices, () => work, { onError: error => { throw error }, onStatus() {} })
  const run = seconds => { for (let i = 0; i < seconds * 40; i++) { tick(); now += .025 } }
  const heard = () => stream.filter(event => event[2] === acid.id).length
  playback.layOut(0)
  playback.launch(0, 0)
  await playback.wake()
  run(4)
  assert(heard() > 0 && playback.stateOf(0).playing.slot === 0, 'explorer clip does not start')
  playback.stopTrack(0)
  run(3)
  const silent = heard()
  run(1)
  assert(heard() === silent && !playback.stateOf(0).playing, 'explorer clip does not stop')
  playback.launch(0, 1)
  tick()
  assert(heard() > silent, 'explorer clip does not start after silence')
  console.log('explorer · ' + voices.size + ' synths')
}

const files = readdirSync('dist', { recursive: true })
assert(!files.some(file => /\.(mp3|wav|m4a|ogg|flac)$/i.test(file)), 'Unexpected audio file')
const pages = files.filter(file => /\.(html|zip)$/.test(file))
assert.deepEqual(pages.sort(), ['index.html', join('explorer', 'index.html'), ...Object.keys(songs).map(slug => join(slug, 'index.html'))].sort())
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
assert(home.includes('href="./explorer/"'), 'Missing link to the Synth explorer')
await checkExplorer()
console.log(`Verified the homepage, the Synth explorer, ${Object.keys(songs).length} studio routes, live synths and playback assets.`)
