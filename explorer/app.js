// The page: drag synths to tracks, edit their clips and launch them.
(async () => {
  const get = id => document.getElementById(id)
  const make = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text) node.textContent = text
    return node
  }
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n))
  const page = document.body, grid = get('grid'), message = get('message')
  let messageTimer
  function say(text, stay) {
    clearTimeout(messageTimer)
    message.textContent = text
    if (text && !stay) messageTimer = setTimeout(() => { message.textContent = '' }, 6000)
  }

  let data
  try {
    const response = await fetch('./synths.json')
    if (!response.ok) throw Error('HTTP ' + response.status)
    data = await response.json()
  } catch (error) {
    console.error(error)
    return say('Could not load the synths. Reload the page to try again.', true)
  }
  const { trackCount } = data, voices = indexVoices(data)

  // ---- Project, saved in this browser --------------------------------------
  const storageKey = 'strudel-sessions:explorer'
  const load = () => { try { return localStorage.getItem(storageKey) } catch { return null } }
  let project = readProject(load(), voices, trackCount), saveTimer
  const history = []
  function save() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(saveNow, 300)
  }
  function saveNow() {
    try { localStorage.setItem(storageKey, JSON.stringify(project)) } catch { /* Keep for this visit. */ }
  }
  // Call this before a change, so that Undo can return to it.
  function remember() {
    const now = JSON.stringify(project)
    if (history.at(-1) === now) return
    history.push(now)
    if (history.length > 100) history.shift()
    get('undo').disabled = false
  }
  function undo() {
    const now = JSON.stringify(project)
    let last = history.pop()
    while (last === now) last = history.pop()
    get('undo').disabled = !history.length
    if (!last) return
    project = JSON.parse(last)
    if (open && !project.tracks[open.track]?.clips[open.slot]) open = null
    everything()
  }
  addEventListener('pagehide', saveNow)

  const playback = createPlayback(data, voices, () => project, {
    onStatus: text => say(text, true),
    onError(error) {
      console.error(error)
      say('Could not play the synths. ' + (error.message || error))
    }
  })
  const voiceOf = track => voices.get(project.tracks[track]?.synth)
  const tracks = Array.from({ length: trackCount }, (_, i) => i)

  // ---- Knobs, one set for each track ------------------------------------------
  // A position runs from 0 to 1. The middle keeps the sound of the song.
  const knobTypes = {
    cut: ['Cut', 'Cutoff', 8], res: ['Res', 'Resonance', 4], decay: ['Decay', 'Decay', 3],
    accent: ['Accent', 'Accent', 0, 1.5], bite: ['Bite', 'Bite', 0, 2], send: ['Send', 'Effect send', 0, 2], level: ['Level', 'Level', 0, 4]
  }
  function factorAt(type, at) {
    const [, , range, top] = knobTypes[type]
    if (range) return range ** (2 * at - 1)
    return at <= .5 ? 2 * at : 1 + (2 * at - 1) * (top - 1)
  }
  const racks = tracks.map(() => make('div', 'ex-rack'))
  function buildRack(track) {
    const voice = voiceOf(track)
    racks[track].replaceChildren()
    for (const type of data.knobTypes) playback.knob(track, type, 1)
    if (!voice) return
    racks[track].style.setProperty('--tr-ink', voice.color)
    for (const type of data.knobTypes.filter(type => voice.knobs.includes(type))) {
      const [short, name] = knobTypes[type], { knobs } = project.tracks[track]
      const root = make('div', 'kn'), caption = make('span', '', short)
      root.append(make('i'), caption)
      root.tabIndex = 0
      root.title = voice.name + ' ' + name + '\nDrag up or down. Double-click to reset.'
      for (const [key, value] of Object.entries({ role: 'slider', 'aria-label': voice.name + ' ' + name, 'aria-valuemin': 0, 'aria-valuemax': 100 })) root.setAttribute(key, value)
      let at = knobs[type] ?? .5, drag
      const show = () => {
        playback.knob(track, type, factorAt(type, at))
        root.style.setProperty('--at', at)
        root.setAttribute('aria-valuenow', Math.round(at * 100))
      }
      const set = next => {
        at = knobs[type] = clamp(next, 0, 1)
        show()
        save()
      }
      show()
      root.onpointerdown = event => {
        if (event.button) return
        root.setPointerCapture(event.pointerId)
        remember()
        drag = { x: event.clientX, y: event.clientY, at }
      }
      root.onpointermove = event => {
        if (drag) set(drag.at + (drag.y - event.clientY + (event.clientX - drag.x) * .5) / (event.shiftKey ? 600 : 150))
      }
      root.onpointerup = root.onpointercancel = () => { drag = null }
      root.ondblclick = () => set(.5)
      root.onkeydown = event => {
        const step = event.shiftKey ? .01 : .05
        const moves = { ArrowUp: at + step, ArrowRight: at + step, ArrowDown: at - step, ArrowLeft: at - step, Home: 0, End: 1, Delete: .5, Backspace: .5 }
        if (!Object.hasOwn(moves, event.key)) return
        event.preventDefault()
        remember()
        set(moves[event.key])
      }
      racks[track].append(root)
    }
  }

  // ---- Grid --------------------------------------------------------------------
  let view = 'edit', open = null, dirty = true, flash = false
  grid.style.setProperty('--ss-lanes', trackCount)
  const button = (className, label, onclick) => {
    const node = make('button', className)
    node.type = 'button'
    if (label) node.setAttribute('aria-label', label)
    node.onclick = onclick
    return node
  }
  const beats = make('div', 'ss-beats'), fill = make('i')
  beats.title = 'Waiting clips start when this strip is full'
  beats.append(fill)
  const head = make('div', 'ss-row ss-head'), body = make('div', 'ss-body')
  const foot = make('div', 'ss-row ss-foot'), knobRow = make('div', 'ss-row ex-knobs')
  head.append(make('span', '', 'Row'))
  foot.append(make('span', '', 'Stop'))
  knobRow.append(make('span'))
  const heads = tracks.map(() => head.appendChild(make('div', 'ex-name')))
  const cells = Array.from({ length: slotCount }, (_, slot) => {
    const row = make('div', 'ss-row'), scene = button('ss-scene', 'Launch row ' + (slot + 1), () => launchScene(slot))
    scene.textContent = slot + 1
    row.append(scene)
    body.append(row)
    return tracks.map(() => row.appendChild(make('div', 'ex-cell')))
  })
  const stops = tracks.map(track => foot.appendChild(button('ss-stop', 'Stop track ' + (track + 1), () => stopTrack(track))))
  const knobCells = tracks.map(() => knobRow.appendChild(make('div')))
  const over = make('div', 'ex-over')
  over.append(make('span'), ...tracks.map(() => make('i')))
  const hint = make('div', 'ex-hint')
  hint.append(make('b', '', 'Drag a synth here'), 'It brings clips from its song along. Click a clip to edit it.')
  grid.append(beats, head, body, foot, knobRow, over, hint)
  const lines = tracks.map(() => make('i', 'ss-line'))

  function sketch(clip) {
    const pitches = clip.notes.map(note => note.pitch), low = Math.min(...pitches), high = Math.max(...pitches)
    const path = clip.notes.filter(note => note.at < clip.bars * 4).map(note => {
      const x = note.at / clip.bars * 25, width = clamp(note.length / clip.bars * 25, 1.5, 100 - x)
      const y = high > low ? 21 - (note.pitch - low) / (high - low) * 18 : 12
      return 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'h' + width.toFixed(1)
    }).join('')
    return '<svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><path d="' + path + '"/></svg>'
  }
  function drawTrack(track) {
    const voice = voiceOf(track), holder = heads[track]
    holder.style.setProperty('--tr-ink', voice?.color || '#fff')
    if (voice) {
      const name = button('ex-track', '', () => openClip(track, open?.track === track ? open.slot : undefined))
      name.append(make('b', '', voice.name), make('small', '', voice.title))
      name.title = voice.name + ' from ' + voice.title + ', ' + voice.track
      const remove = button('ex-remove', 'Remove ' + voice.name + ' from track ' + (track + 1), () => removeTrack(track))
      remove.textContent = '×'
      holder.replaceChildren(name, remove)
    } else holder.replaceChildren(make('span', 'ex-free', String(track + 1)))
    cells.forEach((_, slot) => drawCell(track, slot))
    dirty = true
  }
  function drawCell(track, slot) {
    const voice = voiceOf(track), clip = project.tracks[track]?.clips[slot], cell = cells[slot][track]
    const label = voice ? voice.name + ', row ' + (slot + 1) : 'Track ' + (track + 1) + ', empty'
    const main = button(clip ? 'ss-clip' : 'ss-empty', label + (voice && !clip ? ', no clip' : ''), () => press(track, slot))
    cell.style.setProperty('--tr-ink', voice?.color || '#fff')
    if (!voice) main.tabIndex = -1
    if (clip) {
      main.innerHTML = sketch(clip)
      const go = button('ex-go', 'Launch ' + label, () => launch(track, slot))
      go.textContent = '▶'
      go.title = 'Launch this clip'
      cell.replaceChildren(main, go)
    } else cell.replaceChildren(main)
    main.classList.toggle('ex-open', open?.track === track && open.slot === slot)
    dirty = true
  }

  // ---- Actions -----------------------------------------------------------------
  let lastPress = {}
  function launch(track, slot) {
    if (!project.tracks[track]?.clips[slot]) return stopTrack(track)
    const now = performance.now(), again = lastPress.track === track && lastPress.slot === slot && now - lastPress.at < 400
    lastPress = { track, slot, at: now }
    if (again && playback.once(track, slot)) lastPress = {}
    else playback.launch(track, slot)
    dirty = true
  }
  function launchScene(slot) {
    for (const track of tracks) {
      if (project.tracks[track]?.clips[slot]) playback.launch(track, slot)
      else playback.stopTrack(track)
    }
    dirty = true
  }
  function stopTrack(track) {
    playback.stopTrack(track)
    dirty = true
  }
  function press(track, slot) {
    if (view === 'session') return launch(track, slot)
    if (!project.tracks[track]) return say('Drag a synth to this track first.')
    if (!project.tracks[track].clips[slot]) {
      remember()
      project.tracks[track].clips[slot] = { bars: 1, notes: [] }
      changed(track)
    }
    openClip(track, slot)
  }
  function changed(track) {
    playback.layOut(track)
    save()
    dirty = true
  }
  function openClip(track, slot) {
    if (view === 'session') setView('edit')
    const { clips } = project.tracks[track]
    if (slot === undefined) slot = playback.stateOf(track).playing?.slot ?? clips.findIndex(Boolean)
    if (slot < 0 || !clips[slot]) return press(track, 0)
    const last = open
    open = { track, slot }
    if (last) drawCell(last.track, last.slot)
    drawCell(track, slot)
    showEditor()
    get('editor').scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  function setSynth(track, voice) {
    remember()
    const existing = project.tracks[track]
    if (existing) swapVoice(existing, voice)
    else project.tracks[track] = newTrack(voice)
    buildRack(track)
    changed(track)
    drawTrack(track)
    playback.syncMixers()
    say(existing ? voice.name + ' now plays the clips of track ' + (track + 1) + '.' : voice.name + ' is on track ' + (track + 1) + '. Click a clip to edit it.')
    openClip(track, existing && open?.track === track ? open.slot : undefined)
    showHint()
  }
  function removeTrack(track) {
    remember()
    project.tracks[track] = null
    if (open?.track === track) open = null
    playback.stopTrack(track)
    buildRack(track)
    changed(track)
    drawTrack(track)
    playback.syncMixers()
    showEditor()
    showHint()
    say('Track ' + (track + 1) + ' is empty. Undo brings it back.')
  }
  const showHint = () => { hint.hidden = project.tracks.some(Boolean); hint.style.display = hint.hidden ? 'none' : '' }

  const editor = createEditor(get('editor'), {
    remember,
    change() {
      changed(open.track)
      const { track, slot } = open
      // Keep the button, because it can have the focus.
      cells[slot][track].querySelector('.ss-clip').innerHTML = sketch(project.tracks[track].clips[slot])
    },
    hear(note) {
      // Let the loop speak for itself when the clip plays.
      if (playback.stateOf(open.track).playing?.slot !== open.slot) playback.hearNote(open.track, note)
    }
  })
  const deleteButton = button('', '', () => {
    const { track, slot } = open
    remember()
    project.tracks[track].clips[slot] = null
    open = null
    changed(track)
    drawCell(track, slot)
    showEditor()
  })
  deleteButton.textContent = 'Delete clip'
  const copyButton = button('', '', () => {
    const { track, slot } = open, { clips } = project.tracks[track]
    const free = clips.findIndex((clip, i) => !clip && i > slot), target = free < 0 ? clips.findIndex(clip => !clip) : free
    if (target < 0) return say('This track has no empty row for a copy.')
    remember()
    clips[target] = structuredClone(clips[slot])
    changed(track)
    openClip(track, target)
  })
  copyButton.textContent = 'Duplicate clip'
  function showEditor() {
    editor.open(open && { voice: voiceOf(open.track), clip: project.tracks[open.track].clips[open.slot], label: 'track ' + (open.track + 1) + ', row ' + (open.slot + 1) })
    if (open) editor.extras.before(copyButton, deleteButton)
    heads.forEach((holder, track) => holder.classList.toggle('ex-selected', open?.track === track))
    placeRacks()
  }
  // The knobs sit below the tracks in Session view and beside the clip in Edit view.
  function placeRacks() {
    tracks.forEach(track => knobCells[track].append(racks[track]))
    if (view === 'edit' && open) editor.extras.replaceChildren(racks[open.track])
  }
  function setView(next) {
    view = next
    page.classList.toggle('ex-session', view === 'session')
    for (const name of ['edit', 'session']) get(name).setAttribute('aria-pressed', String(name === view))
    placeRacks()
    dirty = true
  }
  get('edit').onclick = () => setView('edit')
  get('session').onclick = () => {
    setView('session')
    if (project.tracks.some(Boolean)) say('Click a clip to loop it, double-click to play it once.')
  }
  function everything() {
    const tempo = get('tempo')
    tempo.value = project.bpm
    playback.tempo()
    for (const choice of get('blocks').querySelectorAll('button')) choice.setAttribute('aria-pressed', String(Number(choice.textContent) === project.block))
    for (const track of tracks) {
      buildRack(track)
      playback.layOut(track)
      drawTrack(track)
    }
    playback.syncMixers()
    showEditor()
    showHint()
    save()
  }

  // ---- Toolbar -------------------------------------------------------------------
  get('stop').onclick = () => {
    playback.halt()
    dirty = true
  }
  get('undo').disabled = true
  get('undo').onclick = undo
  get('tempo').onchange = event => {
    const bpm = clamp(Math.round(Number(event.target.value)) || project.bpm, 80, 180)
    event.target.value = bpm
    if (bpm === project.bpm) return
    remember()
    project.bpm = bpm
    playback.tempo()
    tracks.forEach(changed)
  }
  for (const choice of get('blocks').querySelectorAll('button')) {
    choice.onclick = () => {
      project.block = Number(choice.textContent)
      for (const other of get('blocks').querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === choice))
      save()
    }
  }
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && !event.target.closest('input')) {
      event.preventDefault()
      undo()
    }
  })

  // ---- Synth browser ----------------------------------------------------------------
  const list = get('synths'), none = make('p', 'ex-none', 'No synth has that name.')
  const groups = data.songs.map(song => {
    const group = make('section'), title = make('h2', '', song.title), chips = make('div', 'ex-chips')
    title.append(make('span', '', song.bpm + ' BPM'))
    const entries = song.synths.map(({ key }) => voices.get(key)).sort((a, b) => a.lane - b.lane).map(voice => {
      const chip = make('div', 'ex-chip')
      chip.style.setProperty('--tr-ink', voice.color)
      const hear = button('', 'Hear ' + voice.name + ' from ' + song.title, null)
      hear.textContent = voice.name
      hear.title = voice.track + ' · Click to hear it, drag it to a track'
      const add = button('ex-add', 'Add ' + voice.name + ' to an empty track', () => {
        const free = project.tracks.findIndex(track => !track)
        if (free < 0) say('All tracks are in use. Drag a synth to a track to replace its sound.')
        else setSynth(free, voice)
      })
      add.textContent = '+'
      chip.append(hear, add)
      dragChip(hear, voice)
      chips.append(chip)
      return { chip, text: (voice.name + ' ' + voice.track + ' ' + song.title).toLowerCase() }
    })
    group.append(title, chips)
    list.append(group)
    return { group, entries }
  })
  list.append(none)
  none.hidden = true
  get('search').oninput = event => {
    const words = event.target.value.toLowerCase().split(/\s+/).filter(Boolean)
    let found = 0
    for (const { group, entries } of groups) {
      let count = 0
      for (const { chip, text } of entries) {
        const match = words.every(word => text.includes(word))
        chip.style.display = match ? '' : 'none'
        count += match
      }
      group.hidden = !count
      found += count
    }
    none.hidden = found > 0
  }

  // Pointer events work for a mouse, a pen and touch. A click plays the synth.
  function dragChip(node, voice) {
    let start, ghost, target = null, dropped = false
    const trackAt = event => {
      const box = grid.getBoundingClientRect()
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return null
      const track = tracks.findIndex(track => event.clientX <= over.children[track + 1].getBoundingClientRect().right + 2)
      return track < 0 ? null : track
    }
    const mark = next => {
      if (target !== null) over.children[target + 1].classList.remove('ex-target')
      target = next
      if (target !== null) over.children[target + 1].classList.add('ex-target')
    }
    const end = () => {
      ghost?.remove()
      page.classList.remove('ex-dragging')
      mark(null)
      start = ghost = null
      removeEventListener('keydown', cancel, true)
    }
    const cancel = event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      dropped = true
      end()
    }
    node.addEventListener('pointerdown', event => {
      if (event.button) return
      dropped = false
      node.setPointerCapture(event.pointerId)
      start = { x: event.clientX, y: event.clientY }
    })
    node.addEventListener('pointermove', event => {
      if (!start) return
      if (!ghost) {
        if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) return
        ghost = make('div', 'ex-ghost', voice.name)
        ghost.style.setProperty('--tr-ink', voice.color)
        page.append(ghost)
        page.classList.add('ex-dragging')
        addEventListener('keydown', cancel, true)
      }
      ghost.style.transform = 'translate(' + (event.clientX + 10) + 'px,' + (event.clientY + 8) + 'px)'
      mark(trackAt(event))
    })
    node.addEventListener('pointerup', () => {
      if (!start) return
      const track = target
      dropped = Boolean(ghost)
      end()
      if (track !== null) setSynth(track, voice)
    })
    node.addEventListener('pointercancel', end)
    node.addEventListener('click', () => {
      if (!dropped) playback.hear(voice)
      dropped = false
    })
  }

  // ---- Akai APC ----------------------------------------------------------------------
  const stateOf = (track, slot) => {
    const { playing, next } = states[track]
    if (next?.slot === slot) return 'queued'
    if (playing?.slot === slot) return 'playing'
    return project.tracks[track]?.clips[slot] ? 'clip' : ''
  }
  const stopState = track => states[track].next === null ? 'queued' : states[track].playing ? 'playing' : ''
  let states = tracks.map(() => ({ playing: null, next: undefined })), access, offset = 0
  const pads = createPads({
    colors: () => tracks.map(track => voiceOf(track)?.color || ''),
    clipState: (track, row) => stateOf(track, offset + row),
    sceneState(row) {
      const found = tracks.map(track => stateOf(track, offset + row)).filter(Boolean)
      if (!found.length) return ''
      if (found.every(state => state === 'playing')) return 'playing'
      return found.includes('queued') && !found.includes('clip') ? 'queued' : ''
    },
    stopState, launch: (track, row) => launch(track, offset + row), launchScene: row => launchScene(offset + row),
    stopLane: stopTrack, stopAll: () => tracks.forEach(stopTrack),
    play() { if (playback.running) playback.halt(); else launchScene(0) },
    move(rows) { offset = clamp(offset + rows, 0, slotCount - pads.rows); dirty = true }
  })
  function listen() {
    for (const input of access.inputs.values()) input.onmidimessage = event => pads.message(input, event.data)
    pads.connect([...access.outputs.values()].filter(output => output.state !== 'disconnected'))
    offset = clamp(offset, 0, slotCount - pads.rows)
    dirty = true
  }
  async function connect() {
    if (!navigator.requestMIDIAccess) return say('This browser does not support Web MIDI. Use Chrome, Edge or Firefox.')
    try {
      access = await navigator.requestMIDIAccess()
      access.onstatechange = listen
      listen()
      get('midi').textContent = 'Disconnect MIDI'
      get('midi').setAttribute('aria-pressed', 'true')
      say(pads.names.length ? pads.names.join(', ') + ' launches the clips.' : 'No Akai APC found. Plug it in to launch clips with its pads.')
    } catch (error) {
      say('MIDI access is blocked. Allow MIDI devices for this site in your browser settings.')
    }
  }
  get('midi').onclick = () => {
    if (!access) return connect()
    pads.dark()
    access.onstatechange = null
    for (const input of access.inputs.values()) input.onmidimessage = null
    access = null
    get('midi').textContent = 'Connect MIDI'
    get('midi').setAttribute('aria-pressed', 'false')
  }
  navigator.permissions?.query({ name: 'midi' })
    .then(permission => { if (permission.state === 'granted') connect() }).catch(() => {})
  addEventListener('pagehide', () => pads.dark())

  // ---- Follow the playback ---------------------------------------------------------------
  let shownKey = '', marked = []
  function follow() {
    states = tracks.map(track => playback.stateOf(track))
    const { at, steps } = playback.progress()
    beats.style.setProperty('--ss-steps', steps)
    fill.style.transform = 'scaleX(' + at.toFixed(4) + ')'
    const lit = Math.floor(performance.now() / 60000 * project.bpm * 2) % 2 === 0
    const key = JSON.stringify(states.map(({ playing, next }) => [playing?.slot, playing?.once, next === null ? -1 : next?.slot, next?.once]))
    if (dirty || lit !== flash || key !== shownKey) {
      dirty = false
      flash = lit
      shownKey = key
      grid.classList.toggle('ss-flash', flash)
      for (const cell of marked) {
        delete cell.dataset.state
        delete cell.dataset.once
      }
      marked = []
      for (const track of tracks) {
        for (const part of [states[track].playing, states[track].next]) {
          const cell = part && cells[part.slot][track].querySelector('.ss-clip')
          if (!cell) continue
          cell.dataset.state = stateOf(track, part.slot)
          if (part.once) cell.dataset.once = ''
          marked.push(cell)
        }
        const playing = states[track].playing && cells[states[track].playing.slot][track].querySelector('.ss-clip')
        if (!playing) lines[track].remove()
        else if (lines[track].parentNode !== playing) playing.append(lines[track])
        stops[track].dataset.state = stopState(track)
      }
      pads.light(flash)
    }
    states.forEach(({ playing }, track) => {
      if (playing) lines[track].style.transform = 'translateX(' + (playing.at * 100).toFixed(2) + '%)'
    })
    const playing = open && states[open.track].playing
    editor.progress(playing && playing.slot === open.slot ? playing.at : null)
  }
  everything()
  setInterval(follow, 25)
})()
