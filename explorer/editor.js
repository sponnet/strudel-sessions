// Edit the notes of one clip. Time runs across and pitch runs up. The lane below
// shows the level of each note, or another setting of its synth.
function createEditor(root, { change, remember, hear }) {
  const make = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text) node.textContent = text
    return node
  }
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n))
  const lowest = 12, highest = 115
  const names = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
  const nameOf = pitch => names[pitch % 12] + (Math.floor(pitch / 12) - 1)
  const laneNames = { level: 'Level', cut: 'Cutoff', accent: 'Accent', bite: 'Bite', bend: 'Bend', sweep: 'Sweep', send: 'Send', dec: 'Decay', pan: 'Pan', vowel: 'Vowel' }

  const bar = make('div', 'ed-bar kn-bar'), title = make('h2'), scroll = make('div', 'ed-scroll'), sheet = make('div', 'ed-sheet')
  const keys = make('div', 'ed-keys'), notes = make('div', 'ed-notes'), line = make('i', 'ed-line')
  const laneName = make('div', 'ed-lane-name'), lane = make('div', 'ed-lane')
  const help = make('p', 'ed-help')
  const lengths = make('div', 'ss-lengths')
  lengths.setAttribute('role', 'group')
  lengths.setAttribute('aria-label', 'Bars in this clip')
  lengths.append(make('span', '', 'Bars'))
  for (const count of [1, 2, 4, 8]) {
    const button = make('button', '', String(count))
    button.type = 'button'
    button.onclick = () => {
      if (count === clip.bars) return
      remember()
      // Repeat the notes when a clip gets longer. Cut them off when it gets shorter.
      const old = clip.bars * 4
      const kept = clip.notes.filter(note => note.at < count * 4)
      for (let at = old; at < count * 4; at += old) kept.push(...clip.notes.map(note => ({ ...note, at: note.at + at, extra: { ...note.extra } })))
      clip.notes = kept
      clip.bars = count
      picked = null
      change()
      draw()
    }
    lengths.append(button)
  }
  const choice = (label, options, value) => {
    const holder = make('label', '', label), select = make('select')
    for (const [key, text] of options) select.append(new Option(text, key))
    select.value = value
    holder.append(select)
    return [holder, select]
  }
  const [snapLabel, snap] = choice('Grid', [[1, '1/4'], [.5, '1/8'], [.25, '1/16'], [1 / 3, '1/8 triplet'], [.125, '1/32']], .25)
  const [settingLabel, setting] = choice('Lane', [['level', 'Level']], 'level')
  setting.onchange = () => drawLane()
  const clearButton = make('button', '', 'Clear notes')
  clearButton.type = 'button'
  clearButton.onclick = () => {
    if (!clip.notes.length) return
    remember()
    clip.notes = []
    picked = null
    change()
    draw()
  }
  const extras = make('div', 'ex-rack')
  bar.append(title, lengths, snapLabel, settingLabel, clearButton, extras)
  sheet.append(keys, notes, laneName, lane)
  scroll.append(sheet)

  let voice, clip, label = '', picked = null, nodes = new Map(), rowHeight = 12, lastLength = null
  const left = at => at / (clip.bars * 4) * 100 + '%'
  const step = () => Number(snap.value)
  const rangeOf = key => key === 'level' ? [0, 1.25] : voice.ranges[key]
  const valueOf = (note, key) => key === 'level' ? note.level : note.extra[key] ?? voice.base[key] ?? rangeOf(key)[0]
  // Cutoff is heard in octaves, so show it that way.
  const toShare = (key, value) => {
    const [low, high] = rangeOf(key)
    return clamp(key === 'cut' ? Math.log(value / low) / Math.log(high / low) : (value - low) / (high - low), 0, 1)
  }
  const fromShare = (key, share) => {
    const [low, high] = rangeOf(key)
    return Number((key === 'cut' ? low * (high / low) ** share : low + (high - low) * share).toFixed(key === 'cut' ? 0 : 3))
  }

  function place(note) {
    let node = nodes.get(note)
    if (!node) {
      node = make('div', 'ed-note')
      node.tabIndex = 0
      node.setAttribute('role', 'button')
      nodes.set(note, node)
      notes.append(node)
    }
    const beats = clip.bars * 4
    node.style.left = left(note.at)
    node.style.width = Math.min(note.length, beats - note.at) / beats * 100 + '%'
    node.style.top = voice.pitched ? (highest - note.pitch) * rowHeight + 'px' : '0'
    node.style.setProperty('--level', clamp(note.level, 0, 1))
    node.classList.toggle('ed-picked', note === picked)
    node.toggleAttribute('data-long', voice.timing.length > 0)
    node.setAttribute('aria-label', (voice.pitched ? nameOf(note.pitch) + ', ' : '') + 'beat ' + Number((note.at + 1).toFixed(2)))
  }
  function drawLane() {
    const key = setting.value
    laneName.textContent = laneNames[key]
    lane.replaceChildren(...clip.notes.map(note => {
      const stem = make('i', note === picked ? 'ed-picked' : '')
      stem.style.left = left(note.at)
      stem.style.height = Math.max(3, toShare(key, valueOf(note, key)) * 100) + '%'
      return stem
    }))
  }
  function update() {
    const present = new Set(clip.notes)
    for (const [note, node] of nodes) if (!present.has(note)) { node.remove(); nodes.delete(note) }
    clip.notes.forEach(place)
    drawLane()
  }
  function draw() {
    for (const button of lengths.querySelectorAll('button')) button.setAttribute('aria-pressed', String(Number(button.textContent) === clip.bars))
    title.replaceChildren(voice.name, make('small', '', label))
    rowHeight = voice.pitched ? 12 : 72
    sheet.classList.toggle('ed-hit', !voice.pitched)
    sheet.style.setProperty('--ed-row', rowHeight + 'px')
    sheet.style.setProperty('--ed-barw', 100 / clip.bars + '%')
    sheet.style.width = clip.bars > 4 ? clip.bars * 25 + '%' : ''
    scroll.style.height = voice.pitched ? '' : '152px'
    notes.style.height = (voice.pitched ? highest - lowest + 1 : 1) * rowHeight + 'px'
    // Percent positions of a background do not land on the bars, so use pixels.
    const width = notes.getBoundingClientRect().width
    if (width) sheet.style.setProperty('--ed-barw', width / clip.bars + 'px')
    nodes = new Map()
    notes.replaceChildren(line)
    update()
  }
  function shade() {
    // Dark rows for the black keys, from the top note down.
    const stops = Array.from({ length: 12 }, (_, i) => {
      const color = names[(highest - i) % 12].length > 1 ? '#00000057' : 'transparent'
      return color + ' ' + i * 12 + 'px ' + (i + 1) * 12 + 'px'
    })
    sheet.style.setProperty('--ed-shade', 'linear-gradient(' + stops.join() + ')')
  }
  shade()

  function pick(note) {
    const last = picked
    picked = note
    for (const changed of [last, note]) if (changed && nodes.has(changed)) place(changed)
    if (note) nodes.get(note).focus({ preventScroll: true })
    drawLane()
  }
  function remove(note) {
    remember()
    clip.notes.splice(clip.notes.indexOf(note), 1)
    if (picked === note) picked = null
    change()
    update()
  }
  const noteAt = node => [...nodes].find(([, other]) => other === node)?.[0]
  const snapped = (at, round = Math.round) => Number((round(at / step() + (round === Math.floor ? 1e-6 : 0)) * step()).toFixed(5))

  // ---- Mouse and touch -----------------------------------------------------
  let drag = null, fresh = null
  const point = event => {
    const box = notes.getBoundingClientRect()
    return { at: (event.clientX - box.left) / box.width * clip.bars * 4, row: Math.floor((event.clientY - box.top) / rowHeight) }
  }
  notes.addEventListener('pointerdown', event => {
    if (event.button) return
    event.preventDefault()
    notes.setPointerCapture(event.pointerId)
    const { at, row } = point(event), node = event.target.closest('.ed-note')
    if (node) {
      const note = noteAt(node), box = node.getBoundingClientRect()
      const edge = voice.timing.length && event.clientX > box.right - Math.min(7, box.width * .4)
      pick(note)
      hear(note)
      drag = { note, at, row, x: event.clientX, y: event.clientY, from: { ...note }, kind: edge ? 'length' : 'move' }
      return
    }
    const start = snapped(at, Math.floor), pitch = voice.pitched ? clamp(highest - row, lowest, highest) : 60
    if (start < 0 || start >= clip.bars * 4) return
    remember()
    const note = newNote(clip, voice, start, pitch, voice.timing.length ? lastLength ?? Math.max(step(), Math.min(voice.length, clip.bars * 4)) : voice.length)
    clip.notes.push(note)
    fresh = { note, at: event.timeStamp }
    change()
    update()
    pick(note)
    hear(note)
    drag = { note, at, row, x: event.clientX, y: event.clientY, from: { ...note }, kind: voice.timing.length ? 'draw' : 'move', saved: true }
  })
  notes.addEventListener('pointermove', event => {
    if (!drag) return
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return
    if (!drag.saved) remember()
    drag.saved = drag.moved = true
    const { note, from, kind } = drag, { at, row } = point(event), end = clip.bars * 4
    if (kind === 'move') {
      const pitch = note.pitch
      // Keep the distance to the grid, so that a played feel survives a move.
      note.at = clamp(Number((from.at + snapped(at - drag.at)).toFixed(5)), 0, end - .01)
      if (voice.pitched) note.pitch = clamp(from.pitch - (row - drag.row), lowest, highest)
      if (note.pitch !== pitch) hear(note)
    } else {
      const until = kind === 'draw' ? snapped(at, Math.ceil) : snapped(from.at + from.length + at - drag.at)
      note.length = clamp(Number((until - note.at).toFixed(5)), Math.min(step(), .125), end - note.at)
      lastLength = note.length
    }
    change()
    place(note)
    drawLane()
  })
  const release = () => { drag = null }
  notes.addEventListener('pointerup', release)
  notes.addEventListener('pointercancel', release)
  notes.addEventListener('dblclick', event => {
    const node = document.elementFromPoint(event.clientX, event.clientY)?.closest('.ed-note')
    const note = node && noteAt(node)
    // The first click of a double click on an empty place adds a note. Keep it.
    if (note && !(note === fresh?.note && event.timeStamp - fresh.at < 700)) remove(note)
  })
  notes.addEventListener('contextmenu', event => {
    const node = event.target.closest('.ed-note')
    event.preventDefault()
    if (node) remove(noteAt(node))
  })

  // Draw across the lane to set one note after the other.
  let drawing = false
  function setValue(event) {
    if (!clip.notes.length) return
    const box = lane.getBoundingClientRect(), beats = clip.bars * 4
    const at = (event.clientX - box.left) / box.width * beats
    const share = clamp(1 - (event.clientY - box.top) / box.height, 0, 1), key = setting.value
    const distance = note => Math.abs(note.at - at)
    const nearest = Math.min(...clip.notes.map(distance))
    if (nearest / beats * box.width > 24) return
    for (const note of clip.notes) {
      // A chord shares one place. Change only the picked note when it is in there.
      if (distance(note) > nearest + 1e-6 || picked && picked !== note && Math.abs(picked.at - note.at) < 1e-6) continue
      if (key === 'level') note.level = fromShare(key, share)
      else note.extra[key] = fromShare(key, share)
      place(note)
    }
    change()
    drawLane()
  }
  lane.addEventListener('pointerdown', event => {
    if (event.button) return
    lane.setPointerCapture(event.pointerId)
    remember()
    drawing = true
    setValue(event)
  })
  lane.addEventListener('pointermove', event => { if (drawing) setValue(event) })
  for (const type of ['pointerup', 'pointercancel']) lane.addEventListener(type, () => { drawing = false })

  // ---- Keyboard --------------------------------------------------------------
  notes.addEventListener('focusin', event => {
    const note = !drag && noteAt(event.target)
    if (note && note !== picked) pick(note)
  })
  notes.addEventListener('keydown', event => {
    if (!picked || event.metaKey || event.ctrlKey) return
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      return remove(picked)
    }
    if (event.key === 'Escape') return pick(null)
    const pitch = { ArrowUp: 1, ArrowDown: -1 }[event.key], time = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!pitch && !time) return
    event.preventDefault()
    remember()
    if (pitch && voice.pitched) picked.pitch = clamp(picked.pitch + pitch * (event.shiftKey ? 12 : 1), lowest, highest)
    else if (time && event.shiftKey && voice.timing.length) picked.length = clamp(picked.length + time * step(), step() / 2, clip.bars * 4 - picked.at)
    else if (time) picked.at = clamp(Number((picked.at + time * step()).toFixed(5)), 0, clip.bars * 4 - .01)
    if (pitch) hear(picked)
    change()
    place(picked)
    drawLane()
  })
  keys.addEventListener('click', event => {
    const button = event.target.closest('button')
    if (button) hear(newNote(clip, voice, 0, Number(button.dataset.pitch), voice.timing.length ? 1 : voice.length))
  })
  new ResizeObserver(() => {
    if (!clip) return
    const width = notes.getBoundingClientRect().width
    if (width) sheet.style.setProperty('--ed-barw', width / clip.bars + 'px')
  }).observe(notes)

  return {
    extras,
    open(next) {
      if (!next) {
        clip = null
        root.replaceChildren()
        return
      }
      const same = clip === next.clip && voice === next.voice
      if (voice !== next.voice) lastLength = null
      ;({ clip, voice, label } = next)
      if (!same || !clip.notes.includes(picked)) picked = null
      root.style.setProperty('--tr-ink', voice.color)
      if (!root.firstChild) root.append(bar, scroll, help)
      const settings = ['level', ...Object.keys(voice.ranges)], last = setting.value
      setting.replaceChildren(...settings.map(key => new Option(laneNames[key], key)))
      setting.value = settings.includes(last) ? last : 'level'
      keys.replaceChildren(...(voice.pitched ? Array.from({ length: highest - lowest + 1 }, (_, i) => highest - i) : [60]).map(pitch => {
        const button = make('button', voice.pitched && nameOf(pitch).length > 2 && names[pitch % 12].length > 1 ? 'ed-black' : '',
          voice.pitched ? pitch % 12 ? '' : nameOf(pitch) : 'Hear')
        button.type = 'button'
        button.tabIndex = voice.pitched ? -1 : 0
        button.dataset.pitch = pitch
        button.setAttribute('aria-label', 'Hear ' + (voice.pitched ? nameOf(pitch) : voice.name))
        return button
      }))
      help.textContent = 'Click to add a note' + (voice.timing.length ? ', drag its right edge to change the length' : '') +
        '. Double-click a note to remove it. Draw in the lane below to change the level or sound of each note.'
      draw()
      if (!same && voice.pitched) {
        const pitches = clip.notes.map(note => note.pitch)
        const middle = pitches.length ? (Math.min(...pitches) + Math.max(...pitches)) / 2 : voice.clips[0]?.notes[0]?.[1] ?? 60
        scroll.scrollTop = (highest - middle) * 12 - (scroll.clientHeight - 64) / 2
        scroll.scrollLeft = 0
      }
    },
    // Show how far the clip is, from 0 to 1, or null when it does not play.
    progress(at) {
      line.hidden = at === null
      line.style.display = at === null ? 'none' : ''
      if (at !== null) line.style.left = at * 100 + '%'
    }
  }
}
