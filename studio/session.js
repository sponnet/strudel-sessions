// Session mode: launch looping clips from the page or an Akai APC.
// Columns are tracks and rows are bars, as in the Ableton Live session view.
(() => {
  const { session, board, rack, bar: toolbar, make, tracks, connect, outputs } = liveStudio
  const { laneOf, controlsOf } = liveKnobs
  const page = document.body
  const playButton = document.getElementById('play'), timeline = document.getElementById('timeline')
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const player = createClipPlayer(tracks.length, controlsOf)
  const lanes = player.lanes

  // Until the engine starts, show the clips from the prepared track preview.
  const [duration, barLength, notes, pickup = 0] = JSON.parse(document.getElementById('trackPreview').textContent)
  let song = indexClips({ duration, bar: barLength, pickup, lengths: notes.map(note => note[2]),
    events: notes.map(([at, name, , freq, amp]) => [at, '/s_new', name, 0, 0, 101, 'amp', amp, 'freq', freq]) },
  laneOf, tracks.length, controlsOf)

  let clipBars = 1, offset = 0
  const sceneCount = () => Math.ceil(song.bars / clipBars)
  const clipAt = (lane, scene) => {
    const start = scene * clipBars
    // The last clip can run past the end of the song. The silence keeps it in step.
    return song.has(lane, start, clipBars) ? { start, length: clipBars } : null
  }
  const sceneOf = clip => Math.floor(clip.start / clipBars)

  // ---- Transport ---------------------------------------------------------
  // The engine sends its queue two seconds ahead. Append each bar just before
  // it starts instead, so a new clip can still make the next block.
  let clock, stream, nextAt = 0, ahead = .16, lastEvent, lead = null, parked = 0
  // The clip that sounds in each track, and the time its first pass started.
  const shown = tracks.map(() => null), startedAt = tracks.map(() => 0)
  // The bars that were sent, each with its place in the current block.
  let changes = [], blocks = []

  session.play = async (score, start, host) => {
    // A new score has new event objects, even when its notes are the same.
    const last = score.source.at(-1), sameSong = last === lastEvent
    if (!sameSong) {
      song = indexClips(score, laneOf, tracks.length, controlsOf)
      if (lastEvent) draw()
      lastEvent = last
    }
    const idle = lanes.every(lane => !lane.current && lane.queued === undefined)
    // A seek or a section button launches that row. Applying a score edit does not.
    if (idle || session.running && sameSong) {
      const scene = Math.floor(Math.max(0, Math.floor((start - song.pickup) / song.bar + .01)) / clipBars)
      launchScene(clamp(scene, 0, sceneCount() - 1))
      show(scene)
    }
    if (session.running) {
      host.engine.set(900, { beat: song.bar / 4 })
      return
    }
    const setup = score.events.slice(0, score.setupCount).filter(event => event[1] !== '/s_new' || event[2] === 'ar_mix')
    stream = [...setup, ...player.groups]
    await host.play({ events: stream, lengths: [], setupCount: stream.length, duration: 604800, bar: song.bar }, 0)
    clock = host.time
    // The fallback engine renders further ahead than the audio worklet.
    ahead = host.engine.mode === 'buffered' ? .3 : .16
    nextAt = clock() + ahead
    session.running = true
    tick()
  }
  // The start of the next bar, in the time of the engine.
  session.grid = () => ({ downbeat: nextAt, bar: song.bar })
  session.halt = () => {
    if (!session.running) return
    parked = session.position()
    session.running = false
    player.reset()
    shown.fill(null)
    changes = []
    lead = null
    blocks = []
    fill.style.transform = ''
    showBlock(clipBars)
    refresh()
  }
  // The place in the song of the clip that started last.
  session.position = () => {
    if (!lead) return parked
    const bars = Math.max(0, clock() - lead.at) / song.bar
    return parked = song.pickup + Math.min(song.bars, lead.clip.start + bars % lead.clip.length) * song.bar
  }

  function tick() {
    if (!session.active) return
    if (session.running) {
      const now = clock()
      while (now > nextAt - ahead) {
        // After a long freeze, continue on the current bar.
        if (now > nextAt + song.bar) {
          const missed = Math.floor((now - nextAt) / song.bar) * song.bar
          nextAt += missed
          // The clips did not move on, so their start times shift too.
          startedAt.forEach((at, lane) => { startedAt[lane] = at + missed })
          for (const change of [...changes, ...blocks]) change.at += missed
          if (lead) lead.at += missed
          continue
        }
        const { events, changed, step, steps } = player.nextBar(song, nextAt, clipBars)
        stream.push(...events)
        for (const lane of changed) changes.push({ at: nextAt, lane, clip: lanes[lane].current })
        blocks.push({ at: nextAt, step, steps })
        nextAt += song.bar
      }
      while (blocks[1]?.at <= now) blocks.shift()
      while (changes.length && changes[0].at <= now) {
        const { at, lane, clip } = changes.shift()
        shown[lane] = clip
        startedAt[lane] = at
        if (clip) lead = { clip, at }
        dirty = true
      }
    }
    // Flash on eighth notes, and keep flashing while the song is paused.
    const beat = session.running && page.classList.contains('live') ?
      (clock() - nextAt) / song.bar + 1000 : performance.now() / 1000 / song.bar
    const lit = Math.floor(beat * 8 + .001) % 2 === 0
    if (lit !== flash) { flash = lit; dirty = true }
    if (dirty) refresh()
    if (session.running) moveLines()
  }

  // The clip waiting for the next block: undefined for none, null for a stop.
  const waiting = lane => lanes[lane].queued !== undefined ? lanes[lane].queued :
    changes.findLast(change => change.lane === lane)?.clip

  function ensurePlaying() {
    if (!page.classList.contains('live') && !playButton.disabled) playButton.click()
  }
  function stopLane(lane) {
    if (shown[lane] || lanes[lane].current) lanes[lane].queued = null
    else lanes[lane].queued = undefined
    dirty = true
  }
  // A second press soon after the first makes the clip play once. The first
  // press has launched it already, so this only marks the same clip.
  const doublePress = 400
  let press = {}
  function launch(lane, scene) {
    if (lane >= tracks.length || scene >= sceneCount()) return
    const now = performance.now(), { clip: last } = press
    if (last && press.lane === lane && press.scene === scene && now - press.at < doublePress &&
      (lanes[lane].queued === last || lanes[lane].queued === undefined && lanes[lane].current === last)) {
      last.once = true
      press = {}
      dirty = true
      return
    }
    const clip = clipAt(lane, scene)
    press = { lane, scene, clip, at: now }
    if (!clip) return stopLane(lane)
    lanes[lane].queued = clip
    dirty = true
    ensurePlaying()
  }
  function launchScene(scene) {
    if (scene >= sceneCount()) return
    tracks.forEach((_, lane) => {
      const clip = clipAt(lane, scene)
      if (clip) lanes[lane].queued = clip
      else stopLane(lane)
    })
    dirty = true
  }
  const stopAll = () => tracks.forEach((_, lane) => stopLane(lane))

  // ---- Page --------------------------------------------------------------
  let dirty = true, flash = false, cells = [], marked = []
  const toggle = make('button', '', 'Session')
  toggle.type = 'button'
  toggle.title = 'Launch and loop clips, one column per track and one row per bar'
  toggle.setAttribute('aria-pressed', 'false')
  toolbar.prepend(toggle)

  const options = make('div', 'kn-bar ss-options')
  const lengths = make('div', 'ss-lengths')
  lengths.setAttribute('role', 'group')
  lengths.setAttribute('aria-label', 'Bars per clip')
  lengths.append(make('span', '', 'Bars per clip'))
  for (const count of [1, 2, 4, 8]) {
    const button = make('button', '', String(count))
    button.type = 'button'
    button.setAttribute('aria-pressed', String(count === clipBars))
    button.onclick = () => {
      const first = offset * clipBars
      clipBars = count
      if (!session.running) showBlock(count)
      for (const other of lengths.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === button))
      offset = 0
      draw()
      show(Math.floor(first / clipBars))
    }
    lengths.append(button)
  }
  const stopButton = make('button', '', 'Stop all clips')
  stopButton.type = 'button'
  stopButton.onclick = stopAll
  const hardware = make('span')
  hardware.setAttribute('role', 'status')
  const exportButton = make('button', '', 'Export MIDI')
  exportButton.type = 'button'
  exportButton.title = 'Download unique clips per track as a ZIP. Alt-click a clip to save just that MIDI file.'
  const exportStatus = make('span')
  exportStatus.setAttribute('role', 'status')
  exportStatus.hidden = true
  function saveMidi(selected) {
    const files = clipExport.files(song, tracks, clipBars, selected)
    exportStatus.hidden = false
    if (!files.length) {
      exportStatus.textContent = 'No notes to export.'
      return
    }
    const link = make('a')
    const slug = location.pathname.split('/').filter(Boolean).at(-1) || 'session'
    const blob = selected ? new Blob([files[0].data], { type: 'audio/midi' }) : clipExport.archive(files)
    link.download = slug + '-' + (selected ? files[0].name : clipBars + 'bar-clips.zip')
    link.href = URL.createObjectURL(blob)
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    exportStatus.textContent = selected ? 'Saved ' + files[0].name :
      'Exported ' + files.length + ' unique MIDI clips.'
  }
  exportButton.onclick = () => saveMidi()
  options.append(lengths, stopButton, exportButton, hardware, exportStatus)
  board.before(options)

  const panel = make('div', 'ss')
  panel.style.setProperty('--ss-lanes', tracks.length)
  // Progress through the current block of bars. Waiting clips start when it is full.
  const beats = make('div', 'ss-beats'), fill = make('i')
  beats.setAttribute('aria-hidden', 'true')
  beats.title = 'Waiting clips start when this strip is full'
  beats.append(fill)
  const showBlock = steps => beats.style.setProperty('--ss-steps', steps)
  showBlock(clipBars)
  const head = make('div', 'ss-row ss-head'), body = make('div', 'ss-body'), foot = make('div', 'ss-row ss-foot')
  head.append(make('span', '', 'Bar'))
  foot.append(make('span', '', 'Stop'))
  const stops = tracks.map(({ name, color }, lane) => {
    const title = make('span', '', name)
    title.style.setProperty('--tr-ink', color)
    head.append(title)
    const button = make('button', 'ss-stop')
    button.type = 'button'
    button.setAttribute('aria-label', 'Stop ' + name)
    button.onclick = () => stopLane(lane)
    foot.append(button)
    return button
  })
  panel.append(beats, head, body, foot)
  rack.before(panel)

  // The section buttons of the song hold the first bar and the name.
  const sections = [...document.querySelectorAll('nav button[data-bar]')]
    .map(button => ({ bar: Number(button.dataset.bar), name: button.lastChild.textContent.trim() }))

  // Draw the notes in a clip: time runs across, pitch runs up.
  function sketch(lane, clip, range) {
    let path = ''
    for (let i = 0; i < clip.length; i++) {
      for (const { event, offset: at, length } of song.lanes[lane].bars[clip.start + i] || []) {
        const x = (i + at / song.bar) / clip.length * 100
        const width = clamp(length / song.bar / clip.length * 100, 2, 100 - x)
        path += 'M' + x.toFixed(1) + ' ' + height(event, range) + 'h' + width.toFixed(1)
      }
    }
    for (const { event, at, offset: from, length } of song.carried(lane, clip.start)) {
      const end = (at + (from + length) / song.bar - clip.start) / clip.length * 100
      path += 'M0 ' + height(event, range) + 'h' + clamp(end, 2, 100).toFixed(1)
    }
    return '<svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d="' + path + '"/></svg>'
  }
  const pitch = event => {
    const i = event.indexOf('freq', 6)
    return i < 0 || !event[i + 1] ? null : Math.log2(event[i + 1])
  }
  function height(event, { low, high }) {
    const value = pitch(event)
    return value === null || high - low < .01 ? 12 : (21 - (value - low) / (high - low) * 18).toFixed(1)
  }
  function draw() {
    const ranges = song.lanes.map(lane => {
      let low = Infinity, high = -Infinity
      for (const bar of lane.bars) for (const { event } of bar || []) {
        const value = pitch(event)
        if (value !== null) { low = Math.min(low, value); high = Math.max(high, value) }
      }
      return { low, high }
    })
    cells = []
    marked = []
    const rows = document.createDocumentFragment()
    let section, group
    for (let scene = 0; scene < sceneCount(); scene++) {
      const row = make('div', 'ss-row'), first = scene * clipBars + 1
      // A row belongs to the section that its first bar is in.
      const current = sections.findLast(({ bar }) => bar < first)
      if (!group || current !== section) {
        section = current
        const holder = make('div', 'ss-section'), side = make('div', 'ss-side')
        group = make('div')
        if (section) {
          const name = make('button', 'ss-name', section.name)
          name.type = 'button'
          name.title = 'Scroll to ' + section.name
          name.onclick = event => {
            event.stopPropagation()
            show(scene)
          }
          side.append(name)
        }
        holder.append(side, group)
        rows.append(holder)
      }
      const last = Math.min(song.bars, first + clipBars - 1)
      const label = first === last ? 'bar ' + first : 'bars ' + first + ' to ' + last
      const start = make('button', 'ss-scene', String(first))
      start.type = 'button'
      start.dataset.scene = scene
      start.setAttribute('aria-label', 'Launch every track, ' + label)
      row.append(start)
      cells.push(tracks.map(({ name, color }, lane) => {
        const clip = clipAt(lane, scene)
        const cell = make('button', clip ? 'ss-clip' : 'ss-empty')
        cell.type = 'button'
        cell.dataset.scene = scene
        cell.dataset.lane = lane
        cell.style.setProperty('--tr-ink', color)
        cell.setAttribute('aria-label', clip ? name + ', ' + label : name + ', empty slot, stops the track')
        if (clip) {
          cell.title = 'Alt-click to export this MIDI clip'
          cell.innerHTML = sketch(lane, clip, ranges[lane])
        }
        else cell.tabIndex = -1
        row.append(cell)
        return cell
      }))
      group.append(row)
    }
    body.replaceChildren(rows)
    dirty = true
  }
  body.addEventListener('click', event => {
    const button = event.target.closest('button')
    if (!button) return
    const scene = Number(button.dataset.scene)
    if (button.dataset.lane !== undefined) {
      const lane = Number(button.dataset.lane)
      if (event.altKey) {
        const clip = clipAt(lane, scene)
        if (clip) saveMidi({ lane, start: clip.start })
        return
      }
      return launch(lane, scene)
    }
    launchScene(scene)
    ensurePlaying()
  })

  // A line in each playing clip shows how far it is. A clip from before a change
  // of "Bars per clip" can be shorter or longer than its cell.
  const lines = tracks.map(() => make('i', 'ss-line'))
  function moveLines() {
    if (!blocks.length) return
    const now = clock(), [{ at, step, steps }] = blocks
    showBlock(steps)
    fill.style.transform = 'scaleX(' + ((step + clamp((now - at) / song.bar, 0, 1)) / steps).toFixed(4) + ')'
    lines.forEach((line, lane) => {
      const clip = shown[lane]
      if (!clip) return
      const first = sceneOf(clip) * clipBars
      const span = Math.max(clip.length, clipBars)
      const bars = Math.max(0, now - startedAt[lane]) / song.bar % clip.length
      line.style.transform = 'translateX(' + ((clip.start - first + bars) / span * 100).toFixed(2) + '%)'
    })
  }

  // The controller and the page show the same rows. Either one can scroll.
  const rowHeight = () => body.querySelector('.ss-row')?.getBoundingClientRect().height || 1
  const gridRows = () => Math.min(8, ...devices.map(device => device.model.rows))
  const expectedScroll = () => Math.min(offset * rowHeight(), body.scrollHeight - body.clientHeight)
  function show(scene) {
    offset = clamp(scene, 0, Math.max(0, sceneCount() - gridRows()))
    body.scrollTop = expectedScroll()
    dirty = true
  }
  body.addEventListener('scroll', () => {
    if (Math.abs(body.scrollTop - expectedScroll()) < rowHeight() / 2) return
    offset = clamp(Math.round(body.scrollTop / rowHeight()), 0, Math.max(0, sceneCount() - gridRows()))
    dirty = true
  })

  // 'playing', 'queued', 'clip' or '' for an empty slot.
  function stateOf(lane, scene) {
    const next = waiting(lane)
    if (next && sceneOf(next) === scene) return 'queued'
    if (shown[lane] && sceneOf(shown[lane]) === scene) return 'playing'
    return cells[scene]?.[lane].classList.contains('ss-clip') ? 'clip' : ''
  }
  function sceneState(scene) {
    const states = tracks.map((_, lane) => stateOf(lane, scene)).filter(Boolean)
    if (!states.length) return ''
    if (states.every(state => state === 'playing')) return 'playing'
    return states.includes('queued') && !states.includes('clip') ? 'queued' : ''
  }
  const stopState = lane => waiting(lane) === null ? 'queued' : shown[lane] ? 'playing' : ''

  function refresh() {
    dirty = false
    panel.classList.toggle('ss-flash', flash)
    for (const cell of marked) {
      delete cell.dataset.state
      delete cell.dataset.once
    }
    marked = []
    tracks.forEach((_, lane) => {
      for (const clip of [shown[lane], waiting(lane)]) {
        const cell = clip && cells[sceneOf(clip)]?.[lane]
        if (!cell) continue
        cell.dataset.state = stateOf(lane, sceneOf(clip))
        if (clip.once) cell.dataset.once = ''
        marked.push(cell)
      }
      const playing = shown[lane] && cells[sceneOf(shown[lane])]?.[lane]
      if (!playing) lines[lane].remove()
      else if (lines[lane].parentNode !== playing) playing.append(lines[lane])
      stops[lane].dataset.state = stopState(lane)
    })
    for (const device of devices) light(device)
  }

  // ---- Akai APC ----------------------------------------------------------
  // Note numbers and colors come from the Akai communication protocols. Blinking
  // in the hardware follows an external clock, so flash the lights from here.
  const models = [
    { test: /apc\s*mini.*mk\s*(2|ii)/i, rows: 8, rgb: true, track: 100, scene: 112, shift: 122, arrows: [4, 5, 6, 7], stopAll: 119 },
    { test: /apc\s*mini/i, rows: 8, rgb: false, track: 64, scene: 82, shift: 98, arrows: [0, 1, 2, 3], stopAll: 89 },
    { test: /apc\s*key\s*25.*mk\s*(2|ii)/i, rows: 5, rgb: true, track: 64, scene: 82, shift: 98, arrows: [0, 1, 2, 3], stop: 81, play: 91 },
    { test: /apc\s*key\s*25/i, rows: 5, rgb: false, track: 64, scene: 82, shift: 98, arrows: [0, 1, 2, 3], stop: 81, play: 91 }
  ]
  // The second port of these controllers carries the keys or the note mode.
  const modelOf = name => /\b(notes|keys|port 2)\b|MIDI(IN|OUT)2/i.test(name || '') ? null :
    models.find(model => model.test.test(name || ''))
  let devices = [], shift = false

  // Palette entries with full saturation: [hue, velocity].
  const palette = [[0, 5], [20, 9], [37, 96], [60, 13], [100, 17], [120, 21], [156, 33], [200, 37], [220, 41], [240, 45], [260, 49], [300, 53], [340, 57], [360, 5]]
  function colorOf(hex, taken) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.trim().slice(i, i + 2), 16) / 255)
    const high = Math.max(r, g, b), range = high - Math.min(r, g, b)
    if (range < .2 && !taken.includes(3)) return 3
    const hue = 60 * (high === r ? ((g - b) / range + 6) % 6 : high === g ? (b - r) / range + 2 : (r - g) / range + 4)
    return palette.filter(entry => !taken.includes(entry[1]))
      .reduce((best, entry) => Math.abs(entry[0] - hue) < Math.abs(best[0] - hue) ? entry : best)[1]
  }
  // Give each track its own color. Neighbors can have almost the same hue.
  const colors = []
  for (const track of tracks) colors.push(colorOf(track.color, colors))

  function send(device, channel, note, velocity) {
    const value = channel << 8 | velocity
    if (device.sent.get(note) === value) return
    device.sent.set(note, value)
    try { device.output.send([0x90 | channel, note, velocity]) } catch { /* The cable was pulled. A port event follows. */ }
  }
  function light(device) {
    const { rows, rgb, track, scene: sceneNote } = device.model
    for (let row = 0; row < rows; row++) {
      const scene = offset + row
      for (let column = 0; column < 8; column++) {
        const note = (rows - 1 - row) * 8 + column
        const state = column < tracks.length && scene < sceneCount() ? stateOf(column, scene) : ''
        const on = state === 'playing' || state === 'queued' && flash
        // RGB pads: channel 6 is full brightness and channel 1 is 25%.
        if (rgb) send(device, on ? 6 : state === 'clip' ? 1 : 0, note, on || state === 'clip' ? colors[column] : 0)
        else send(device, 0, note, on ? 1 : state === 'clip' ? 5 : 0)
      }
      const state = sceneState(scene)
      send(device, 0, sceneNote + row, state === 'playing' || state === 'queued' && flash ? 1 : 0)
    }
    for (let column = 0; column < 8; column++) {
      const state = column < tracks.length ? stopState(column) : ''
      send(device, 0, track + column, state === 'playing' || state === 'queued' && flash ? 1 : 0)
    }
  }
  session.dark = () => {
    for (const device of devices) {
      for (const note of device.sent.keys()) send(device, 0, note, 0)
    }
    devices = []
    describeHardware()
  }
  session.ports = () => {
    if (!session.active) return
    // Forget what was sent. A controller that returns starts dark.
    devices = outputs().flatMap(output => {
      const model = modelOf(output.name)
      return model ? [{ output, model, sent: new Map() }] : []
    })
    describeHardware()
    show(offset)
  }
  function describeHardware() {
    hardware.textContent = devices.length ?
      devices.map(device => device.output.name).join(', ') + ' · Shift with ▲ ▼ changes the page, ◀ ▶ moves one row.' :
      'Click a clip to loop it, double-click to play it once. Connect an Akai APC to use its pads.'
  }
  session.message = (input, data) => {
    const model = session.active && modelOf(input.name)
    if (!model || !data || data.length < 3) return false
    const kind = data[0] >> 4
    if (kind !== 8 && kind !== 9) return false
    // Pads and buttons use channel 0. The other channels are keys and drum mode.
    if (data[0] & 15) return true
    const note = data[1], down = kind === 9 && data[2] > 0
    if (note === model.shift) shift = down
    if (!down || note === model.shift) return true
    const button = note - model.track, row = note - model.scene
    if (note < model.rows * 8) launch(note % 8, offset + model.rows - 1 - (note >> 3))
    else if (note === model.stop || shift && note === model.stopAll) stopAll()
    else if (note === model.play) playButton.click()
    else if (button >= 0 && button < 8) {
      if (!shift) { if (button < tracks.length) stopLane(button) }
      else {
        const move = [-model.rows, model.rows, -1, 1][model.arrows.indexOf(button)]
        if (move) show(offset + move)
      }
    } else if (row >= 0 && row < model.rows && !shift) {
      launchScene(offset + row)
      ensurePlaying()
    }
    return true
  }

  // ---- Mode --------------------------------------------------------------
  let timer
  toggle.onclick = () => {
    if (playButton.disabled) return
    const at = session.running ? session.position() : Number(timeline.value)
    if (session.active) {
      session.dark()
      session.halt()
      clearInterval(timer)
      for (const lane of lanes) lane.queued = undefined
    }
    session.active = !session.active
    page.classList.toggle('ss-active', session.active)
    toggle.setAttribute('aria-pressed', String(session.active))
    if (session.active) {
      parked = at
      if (!cells.length) draw()
      show(Math.floor(Math.max(0, (at - song.pickup) / song.bar + .01) / clipBars))
      session.ports()
      connect()
      timer = setInterval(tick, 25)
    }
    // Continue from the same place. This restarts the engine if it is playing.
    timeline.value = at
    timeline.onchange()
  }
  addEventListener('pagehide', () => session.dark())
  describeHardware()
})()
