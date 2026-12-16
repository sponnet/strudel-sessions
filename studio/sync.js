// MIDI clock: 24 pulses for each beat, so synths and drum machines can follow.
const clockPulses = 96

// The pulses of a song with 4 beats in a bar. The first one is on the first
// downbeat at or after `from`, so a pattern always starts with the bar.
function createPulses(from, downbeat, bar) {
  const start = downbeat + Math.ceil((from - downbeat) / bar - .002) * bar
  let count = 0
  return {
    start,
    // Return the pulses up to the given time that were not returned before.
    until(time) {
      const pulses = []
      for (let at; (at = start + count * bar / clockPulses) <= time; count++) {
        pulses.push({ at, downbeat: count % clockPulses === 0 })
      }
      return pulses
    }
  }
}

// Send the clock to the chosen MIDI outputs while the engine plays.
function createClockSender(outputs) {
  const START = [0xFA], STOP = [0xFC], PULSE = [0xF8]
  // Pulses are sent this many milliseconds early, with the time they are due.
  const ahead = 60
  const running = new Set()
  let song, pulses, timer, mapping, last = 0
  const send = (output, data, at) => {
    try { output.send(data, at) } catch { running.delete(output) /* The cable was pulled. */ }
  }

  // The time in milliseconds when the speakers play the start of the song.
  function origin() {
    const { context, time } = song, stamp = context.getOutputTimestamp?.()
    const heard = stamp?.performanceTime ? stamp.performanceTime - stamp.contextTime * 1000 :
      performance.now() + ((context.outputLatency || context.baseLatency || 0) - context.currentTime) * 1000
    // The browser's estimate jitters. Follow it slowly, so the tempo stays steady.
    if (mapping === undefined || Math.abs(heard - mapping) > 50) mapping = heard
    else mapping += (heard - mapping) * .02
    return mapping + (context.currentTime - time()) * 1000
  }

  function tick() {
    const at = song.time()
    if (!pulses) {
      // The engine holds its clock at the start position until the sound begins.
      if (at <= song.from) return
      pulses = createPulses(song.from, song.downbeat, song.bar)
    }
    if (at >= song.duration) return stop()
    const zero = origin(), now = performance.now()
    for (const pulse of pulses.until((now + ahead - zero - sender.offset) / 1000)) {
      const due = Math.max(last, now, zero + sender.offset + pulse.at * 1000)
      for (const output of outputs()) {
        if (pulse.downbeat && !running.has(output)) {
          running.add(output)
          send(output, START, due)
        }
        if (running.has(output)) send(output, PULSE, due)
      }
      last = due
    }
  }

  function halt() {
    clearInterval(timer)
    pulses = mapping = undefined
    for (const output of running) release(output)
  }
  // Stop now, and once more after the pulses that are already on their way.
  function release(output) {
    if (!running.delete(output)) return
    send(output, STOP)
    if (last > performance.now()) send(output, STOP, last + .5)
  }
  function go() {
    halt()
    timer = setInterval(tick, 5)
  }
  function stop() {
    halt()
    song?.context.removeEventListener('statechange', stateChanged)
    song = undefined
  }
  // Pause suspends the audio. Continue on the next bar after it resumes.
  function stateChanged() {
    if (song.context.state !== 'running') return halt()
    song.from = song.time()
    go()
  }
  const sender = {
    // Milliseconds to send late, or early when negative.
    offset: 0,
    // `time` is the engine clock in seconds, and `downbeat` is the start of any bar.
    start({ context, time, from, downbeat, bar, duration }) {
      stop()
      song = { context, time, from, downbeat, bar, duration }
      context.addEventListener('statechange', stateChanged)
      if (context.state === 'running') go()
    },
    stop, release
  }
  return sender
}

// The engine schedules notes on the system clock, which keeps running during a
// pause. Take every pause off that clock, so the notes stay with the playhead.
function holdThroughPause({ audioContext: context, sonic }) {
  // The fallback engine schedules on the audio clock and needs no correction.
  if (!sonic?.clock) return () => {}
  const { clock } = sonic
  let offset = 0
  const engineGap = () => clock.now() - offset - context.currentTime
  const systemGap = () => performance.now() / 1000 - context.currentTime
  const engineStart = engineGap(), systemStart = systemGap()
  function correct() {
    const paused = systemGap() - systemStart, measured = engineGap() - engineStart
    // The engine notices a pause a moment after it resumes. Until then, use the
    // length of the pause. After that, its own measurement is more precise.
    const next = -(Math.abs(measured - paused) < .1 ? measured : paused)
    if (Math.abs(next - offset) < .004) return
    offset = Math.round(next * 1000) / 1000
    clock.setClockOffset(offset)
  }
  const resume = context.resume.bind(context)
  context.resume = () => {
    if (context.state === 'suspended') correct()
    return resume()
  }
  const timer = setInterval(() => { if (context.state === 'running') correct() }, 25)
  return () => clearInterval(timer)
}
