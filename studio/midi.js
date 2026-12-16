// Track knobs, Web MIDI and MIDI learn. This runs after the studio script.
const liveStudio = (() => {
  const { types, knobs, mapEvents } = liveKnobs
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const make = (tag, className, text) => {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text) node.textContent = text
    return node
  }

  // ---- Live engine -------------------------------------------------------
  const factors = Object.fromEntries(knobs.map(k => [k.control, 1]))
  // Session mode fills in these hooks.
  const session = {}
  const clock = createClockSender(() => clockOutputs())
  let engine
  const startEngine = globalThis.makeSonic
  globalThis.makeSonic = async options => {
    const started = await startEngine(options)
    const { play, time, stop, dispose, replaceSynth } = started
    const letGo = holdThroughPause(started)
    let bar
    started.play = async (score, start) => {
      const mapped = mapEvents(score, factors)
      // Launching another row in Session mode does not interrupt the beat.
      const flowing = session.active && session.running
      if (!flowing) clock.stop()
      const result = session.active ? await session.play({ ...mapped, source: score.events }, start, { play, time, engine: started }) : await play(mapped, start)
      if (!flowing || score.bar !== bar) {
        const grid = session.active ? session.grid() : { downbeat: score.pickup || 0, bar: score.bar }
        const from = !session.active ? start : flowing ? time() : 0
        clock.start({ context: started.audioContext, time, from, duration: session.active ? Infinity : score.duration, ...grid })
      }
      bar = score.bar
      // Include any knob turned while the engine was starting.
      started.set(900, factors)
      return result
    }
    started.time = () => session.running ? session.position() : time()
    started.stop = () => {
      clock.stop()
      session.halt?.()
      return stop()
    }
    // The studio drops a failed engine and starts a new one on the next Play.
    started.dispose = () => {
      letGo()
      clock.stop()
      session.halt?.()
      return dispose()
    }
    started.replaceSynth = (name, bytes, params) =>
      replaceSynth(name, bytes, name === 'ar_mix' ? { ...params, ...factors } : params)
    return engine = started
  }

  // A knob position runs from 0 to 1. The middle keeps the value in the score.
  function factorAt(type, at) {
    const { range, top } = types[type]
    if (range) return range ** (2 * at - 1)
    return at <= .5 ? 2 * at : 1 + (2 * at - 1) * (top - 1)
  }
  function describe(type, factor) {
    return types[type].range ? '×' + factor.toFixed(2) : Math.round(factor * 100) + '%'
  }

  // ---- Targets: the track knobs and the Live mix faders ------------------
  const targets = new Map()
  const tracks = [...document.querySelectorAll('#tr-rail .tr-label')]
  const rack = make('div', 'kn-rack')
  rack.setAttribute('role', 'group')
  rack.setAttribute('aria-label', 'Track knobs')
  rack.append(make('div', 'kn-head', 'Knobs'))
  const rows = tracks.map(label => {
    const row = make('div', 'kn-row')
    row.style.setProperty('--tr-ink', label.style.getPropertyValue('--tr-ink'))
    row.append(make('b', '', label.firstChild.nodeValue))
    rack.append(row)
    return row
  })
  for (const knob of knobs) {
    const type = types[knob.type]
    const track = tracks[knob.lane].firstChild.nodeValue
    const root = make('div', 'kn')
    const dial = make('i'), caption = make('span', '', type.label)
    root.append(dial, caption)
    root.tabIndex = 0
    root.setAttribute('role', 'slider')
    root.setAttribute('aria-label', track + ' ' + type.name)
    root.setAttribute('aria-valuemin', '0')
    root.setAttribute('aria-valuemax', '100')
    rows[knob.lane].append(root)
    let at = .5, timer, drag
    const target = {
      id: knob.id, root, name: track + ' ' + type.name,
      midi: value => target.set(value <= 64 ? value / 128 : .5 + (value - 64) / 126),
      nudge: steps => target.set(at + steps / 127),
      set(next, quiet) {
        at = clamp(next, 0, 1)
        const factor = factorAt(knob.type, at), text = describe(knob.type, factor)
        factors[knob.control] = factor
        engine?.set(900, { [knob.control]: factor })
        root.style.setProperty('--at', at)
        root.setAttribute('aria-valuenow', Math.round(at * 100))
        root.setAttribute('aria-valuetext', text)
        if (quiet) return
        caption.textContent = text
        clearTimeout(timer)
        timer = setTimeout(() => { caption.textContent = type.label }, 900)
      }
    }
    target.set(.5, true)
    targets.set(knob.id, target)
    root.addEventListener('pointerdown', e => {
      if (learning || e.button) return
      root.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, y: e.clientY, at }
    })
    root.addEventListener('pointermove', e => {
      if (!drag) return
      const distance = drag.y - e.clientY + (e.clientX - drag.x) * .5
      target.set(drag.at + distance / (e.shiftKey ? 600 : 150))
    })
    const release = () => { drag = null }
    root.addEventListener('pointerup', release)
    root.addEventListener('pointercancel', release)
    root.addEventListener('dblclick', () => { if (!learning) target.set(.5) })
    root.addEventListener('keydown', e => {
      if (learning) return
      const step = e.shiftKey ? .01 : .05
      const moves = { ArrowUp: at + step, ArrowRight: at + step, ArrowDown: at - step, ArrowLeft: at - step,
        Home: 0, End: 1, Delete: .5, Backspace: .5 }
      if (!Object.hasOwn(moves, e.key)) return
      e.preventDefault()
      target.set(moves[e.key])
    })
  }
  for (const root of document.querySelectorAll('#faders .fader')) {
    const input = root.querySelector('input')
    targets.set('mix.' + input.id.slice(2), {
      id: 'mix.' + input.id.slice(2), root, name: input.getAttribute('aria-label'),
      midi(value) {
        input.value = value / 127 * Number(input.max)
        input.dispatchEvent(new Event('input'))
      },
      nudge(steps) { this.midi(Number(input.value) / Number(input.max) * 127 + steps) }
    })
  }

  // ---- Toolbar -----------------------------------------------------------
  const bar = make('div', 'kn-bar')
  const button = (text, title) => {
    const node = make('button', '', text)
    node.type = 'button'
    node.title = title
    bar.append(node)
    return node
  }
  const connectButton = button('Connect MIDI', 'Use a MIDI controller with this studio')
  const learnButton = button('MIDI learn', 'Assign hardware knobs to controls on this page')
  const clockButton = button('Clock out', 'Let other synths and drum machines follow the beat')
  const message = make('span')
  message.setAttribute('role', 'status')
  bar.append(message)
  const unmapButton = button('Clear MIDI', 'Remove every MIDI assignment for this song')
  const resetButton = button('Reset knobs', 'Return every track knob to the sound in the score')
  learnButton.setAttribute('aria-pressed', 'false')
  connectButton.setAttribute('aria-pressed', 'false')
  const board = document.querySelector('.tr-board')
  board.before(bar)
  board.append(rack)
  resetButton.onclick = () => knobs.forEach(k => targets.get(k.id).set(.5, true))

  // ---- Assignments, saved per song ---------------------------------------
  // Each control has one CC. A CC, on its channel, can drive several controls.
  const storageKey = 'strudel-sessions:midi:' + location.pathname.replace(/index\.html$/, '')
  const assigned = new Map()
  try {
    for (const entry of Object.entries(JSON.parse(localStorage.getItem(storageKey)) || {})) {
      // Older versions saved the CC first, with one control for each.
      const [id, cc] = targets.has(entry[0]) ? entry : entry.reverse()
      if (/^\d+:\d+$/.test(cc) && targets.has(id)) assigned.set(id, cc)
    }
  } catch { /* Storage can be blocked or damaged. Start without assignments. */ }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(assigned))) } catch { /* Keep for this visit. */ }
    showAssignments()
  }
  const ccLabel = cc => 'CC ' + cc.split(':')[1]
  const targetsOf = cc => [...assigned].filter(([, other]) => other === cc).map(([id]) => targets.get(id))
  function showAssignments() {
    for (const target of targets.values()) {
      const cc = assigned.get(target.id)
      if (cc) target.root.dataset.cc = ccLabel(cc)
      else delete target.root.dataset.cc
      if (target.id.startsWith('track')) {
        target.root.title = target.name + (cc ? ' · ' + ccLabel(cc) + ', channel ' + (Number(cc.split(':')[0]) + 1) : '') +
          '\nDrag up or down. Double-click to reset.'
      }
    }
    unmapButton.disabled = !assigned.size
  }
  unmapButton.onclick = () => {
    assigned.clear()
    save()
    showStatus('All MIDI assignments removed.')
  }

  // ---- Web MIDI ----------------------------------------------------------
  let access, learning = false, armed = null
  const inputs = () => access ? [...access.inputs.values()].filter(input => input.state !== 'disconnected') : []
  function showStatus(text) {
    if (!text) {
      const names = inputs().map(input => input.name || 'MIDI input').join(', ')
      if (learning && access && !names) text = 'No MIDI controller found. Plug it in to continue.'
      else if (learning) text = armed ? 'Turn a hardware knob for ' + armed.name + '. Delete removes its assignment.' : 'Click a knob or fader to assign it.'
      else if (access) text = names ? 'Listening to ' + names : 'No MIDI controller found. Plug it in to continue.'
      else text = 'Drag a knob, or connect a MIDI controller.'
    }
    message.textContent = text
  }
  function receive(input, { data }) {
    if (session.message?.(input, data)) return
    // Control change only. Controllers 120 to 127 are channel mode messages.
    if (!data || data.length < 3 || data[0] >> 4 !== 11 || data[1] >= 120) return
    const cc = (data[0] & 15) + ':' + data[1]
    if (learning && armed) {
      const target = armed
      assigned.set(target.id, cc)
      save()
      arm(null)
      const others = targetsOf(cc).filter(other => other !== target).map(other => other.name)
      showStatus(target.name + ' now follows ' + ccLabel(cc) + (others.length ? ', together with ' + others.join(', ') : '') + '. Click another control, or leave MIDI learn.')
    }
    // The APC Key 25 mk2 has endless knobs that send steps in two's complement.
    const endless = /apc\s*key\s*25.*mk\s*(2|ii)/i.test(input.name)
    for (const target of targetsOf(cc)) {
      if (endless) target.nudge(data[2] < 64 ? data[2] : data[2] - 128)
      else target.midi(data[2])
    }
  }
  function listen() {
    for (const input of inputs()) input.onmidimessage = event => receive(input, event)
    showClock()
    session.ports?.()
    showStatus()
  }
  async function connect() {
    if (access) return true
    if (!navigator.requestMIDIAccess) {
      showStatus('This browser does not support Web MIDI. Open the studio in Chrome, Edge or Firefox.')
      return false
    }
    connectButton.disabled = true
    showStatus('Waiting for MIDI permission…')
    try {
      access = await navigator.requestMIDIAccess()
      access.onstatechange = listen
      connectButton.textContent = 'Disconnect MIDI'
      connectButton.setAttribute('aria-pressed', 'true')
      listen()
      return true
    } catch (error) {
      showStatus(/NotAllowed|Security/.test(error.name) ?
        'MIDI access is blocked. Allow MIDI devices for this site in your browser settings.' :
        'Unable to open MIDI. ' + (error.message || error))
      return false
    } finally { connectButton.disabled = false }
  }
  function disconnect() {
    session.dark?.()
    clockOutputs().forEach(clock.release)
    setLearning(false)
    access.onstatechange = null
    for (const input of access.inputs.values()) input.onmidimessage = null
    access = null
    connectButton.textContent = 'Connect MIDI'
    connectButton.setAttribute('aria-pressed', 'false')
    showStatus()
    showClock()
  }
  connectButton.onclick = () => access ? disconnect() : connect()

  // ---- MIDI clock --------------------------------------------------------
  // The chosen outputs are saved by name and apply to every song.
  const clockKey = 'strudel-sessions:clock'
  const clockNames = new Set()
  try {
    const saved = JSON.parse(localStorage.getItem(clockKey)) || {}
    for (const name of saved.outputs || []) clockNames.add(String(name))
    clock.offset = clamp(Number(saved.offset) || 0, -200, 200)
  } catch { /* Start without clock outputs. */ }
  function saveClock() {
    try { localStorage.setItem(clockKey, JSON.stringify({ outputs: [...clockNames], offset: clock.offset })) } catch { /* Keep for this visit. */ }
  }
  const nameOf = output => output.name || 'MIDI output'
  const outputs = () => access?.outputs ? [...access.outputs.values()].filter(output => output.state !== 'disconnected') : []
  const clockOutputs = () => outputs().filter(output => clockNames.has(nameOf(output)))

  const clockPanel = make('div', 'kn-bar kn-clock')
  clockPanel.hidden = true
  const ports = make('div'), hint = make('span')
  ports.setAttribute('role', 'group')
  ports.setAttribute('aria-label', 'Send the clock to')
  const delay = make('label', '', 'Delay'), delayInput = make('input')
  delay.title = 'Send the clock later, or earlier with a negative number, until both play together'
  delayInput.type = 'number'
  delayInput.min = -200
  delayInput.max = 200
  delayInput.value = clock.offset
  delayInput.onchange = () => {
    clock.offset = delayInput.value = clamp(Math.round(Number(delayInput.value)) || 0, -200, 200)
    saveClock()
  }
  delay.append(delayInput, 'ms')
  clockPanel.append(ports, delay, hint)
  bar.after(clockPanel)
  function showClock() {
    ports.replaceChildren(...outputs().map(output => {
      const name = nameOf(output), port = make('button', '', name)
      port.type = 'button'
      port.setAttribute('aria-pressed', String(clockNames.has(name)))
      port.onclick = () => {
        if (clockNames.has(name)) {
          clockOutputs().filter(other => nameOf(other) === name).forEach(clock.release)
          clockNames.delete(name)
        } else clockNames.add(name)
        saveClock()
        showClock()
        ;[...ports.children].find(other => other.textContent === name)?.focus()
      }
      return port
    }))
    const active = clockOutputs()
    clockButton.setAttribute('aria-pressed', String(active.length > 0))
    hint.textContent = !outputs().length ? 'No MIDI output found. Plug in a synth or a MIDI interface.' :
      !active.length ? 'Choose where to send the clock.' :
      active.some(output => /\bTD-?3/i.test(output.name)) ?
        'On the TD-3, hold BACK and WRITE/NEXT, then press 3 for USB and 7 for 24 pulses. Its pattern starts on the next bar.' :
        'Set the synth to follow external MIDI clock. Its pattern starts on the next bar.'
  }
  clockButton.setAttribute('aria-expanded', 'false')
  clockButton.onclick = async () => {
    if (clockPanel.hidden && !await connect()) return
    clockPanel.hidden = !clockPanel.hidden
    clockButton.setAttribute('aria-expanded', String(!clockPanel.hidden))
  }
  showClock()
  addEventListener('pagehide', () => clockOutputs().forEach(clock.release))

  // ---- MIDI learn --------------------------------------------------------
  function arm(target) {
    armed?.root.classList.remove('kn-armed')
    armed = target
    armed?.root.classList.add('kn-armed')
  }
  function setLearning(on) {
    learning = on
    arm(null)
    document.body.classList.toggle('kn-learning', on)
    learnButton.setAttribute('aria-pressed', String(on))
    showStatus()
  }
  learnButton.onclick = async () => {
    if (learning) setLearning(false)
    else if (await connect()) setLearning(true)
  }
  for (const target of targets.values()) {
    const choose = e => {
      if (!learning) return
      e.preventDefault()
      e.stopPropagation()
      arm(armed === target ? null : target)
      showStatus()
    }
    target.root.addEventListener('click', choose, true)
    target.root.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') choose(e) })
  }
  document.addEventListener('keydown', e => {
    if (!learning || e.target.closest('textarea')) return
    if (e.key === 'Escape') setLearning(false)
    else if (armed && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault()
      const target = armed
      assigned.delete(target.id)
      save()
      arm(null)
      showStatus(target.name + ' has no MIDI assignment.')
    }
  })

  showAssignments()
  showStatus()
  // Reconnect without a prompt when this site already has permission.
  navigator.permissions?.query({ name: 'midi' })
    .then(permission => { if (permission.state === 'granted') connect() }).catch(() => {})
  return {
    session, board, rack, bar, make, connect, outputs,
    tracks: tracks.map(label => ({ name: label.firstChild.nodeValue, color: label.style.getPropertyValue('--tr-ink') }))
  }
})()
