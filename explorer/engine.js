// Play the clips. One engine runs the mixer of every song that is in use, so a
// synth keeps the echoes and reverb it has in its own song.
function createPlayback(data, voices, project, { onError, onStatus }) {
  const { trackCount, knobTypes, knobBus, songs } = data
  const player = createClipPlayer(trackCount, () => [])
  const { lanes } = player
  const previewGroup = 3000
  const beat = () => 60 / project().bpm
  const song = { bar: beat() * 4, lanes: Array.from({ length: trackCount }, () => ({ bars: [], held: [] })), carried: () => [] }
  const voiceOf = track => voices.get(project().tracks[track]?.synth)
  const links = track => voiceOf(track).knobs.flatMap(type =>
    ['k_' + type, 'c' + (knobBus + track * knobTypes.length + knobTypes.indexOf(type))])
  const factors = Array(trackCount * knobTypes.length).fill(1)

  let sonic, starting, running = false, stream, ahead = .16, nextAt = 0, node = 5e5
  // The bars that were sent. The first one is the bar that sounds now.
  let sent = []
  let preview = [], previewSong = null
  const mixers = new Set()
  const clock = () => sonic.time()

  const decode = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0))
  const mixerValues = number => Object.entries({ ...songs[number].mixer.values, beat: beat() }).flat()
  const wanted = () => new Set([...project().tracks.keys()].filter(voiceOf).map(track => voiceOf(track).song)
    .concat(previewSong ?? []))

  async function start() {
    onStatus('Starting synths…')
    if (!sonic) {
      const audioContext = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
      const defs = {}
      for (const { id, code } of [data.key, data.master, ...songs.flatMap(song => [song.mixer, ...song.synths])]) defs[id] = decode(code)
      sonic = await makeSonic({
        audioContext, defs, onError,
        scsynthOptions: { randomSeed: 32174, maxWireBufs: 512, realTimeMemorySize: 65536 }
      })
      ahead = sonic.mode === 'buffered' ? .3 : .16
    }
    mixers.clear()
    for (const number of wanted()) mixers.add(number)
    stream = [
      [0, '/g_new', 101, 0, 0],
      [0, '/s_new', data.key.id, 899, 1, 0],
      [0, '/s_new', data.master.id, 900, 1, 0, ...factors.flatMap((value, i) => ['k' + i, value])],
      ...[...mixers].map(number => [0, '/s_new', songs[number].mixer.id, 910 + number, 2, 900, ...mixerValues(number)]),
      ...player.groups, [0, '/g_new', previewGroup, 0, 101]
    ]
    await sonic.play({ events: stream, lengths: [], setupCount: stream.length, duration: 604800, bar: song.bar }, 0)
    nextAt = 0
    sent = []
    running = true
    onStatus('')
  }
  function wake() {
    if (running) return Promise.resolve(true)
    return starting ||= start().then(() => true, error => {
      sonic?.dispose().catch(() => {})
      sonic = null
      onStatus('')
      onError(error)
      return false
    }).finally(() => { starting = null })
  }

  // Start the mixers that are needed and free the others.
  function syncMixers() {
    if (!running) return
    const now = clock() + .01, needed = wanted()
    for (const number of needed) {
      if (mixers.has(number)) continue
      mixers.add(number)
      stream.push([now, '/s_new', songs[number].mixer.id, 910 + number, 2, 900, ...mixerValues(number)])
    }
    for (const number of mixers) {
      if (needed.has(number)) continue
      mixers.delete(number)
      stream.push([now, '/n_free', 910 + number])
    }
  }

  function tick() {
    if (!running) return
    const now = clock()
    while (preview.length && preview[0][0] <= now + ahead) stream.push(preview.shift())
    if (lanes.every(lane => !lane.current && lane.queued === undefined)) return
    // The first clip after silence starts right away.
    let first = lanes.every(lane => !lane.current)
    if (first) nextAt = Math.max(now + ahead, (sent.at(-1)?.at ?? 0) + .1)
    while (first || now > nextAt - ahead) {
      first = false
      if (now > nextAt + song.bar) {
        // After a long freeze, continue on the current bar.
        const missed = Math.floor((now - nextAt) / song.bar) * song.bar
        nextAt += missed
        for (const bar of sent) bar.at += missed
        continue
      }
      const { events, step, steps } = player.nextBar(song, nextAt, project().block)
      stream.push(...events)
      sent.push({ at: nextAt, bar: song.bar, step, steps, lanes: lanes.map(({ current, position }) => ({ clip: current, position })) })
      nextAt += song.bar
      if (lanes.every(lane => !lane.current)) break
    }
  }

  const slotOf = clip => clip.start / longestClip
  const current = () => {
    if (!running) return null
    const now = clock()
    while (sent[1]?.at <= now) sent.shift()
    return sent[0]?.at <= now ? sent[0] : null
  }
  function queue(track, clip) {
    lanes[track].queued = clip ?? (lanes[track].current ? null : undefined)
  }

  function sound(events) {
    const now = clock() + .03
    preview = [[now, '/n_set', previewGroup, 'k_on', 0], [now + .08, '/g_freeAll', previewGroup]]
    let end = 0
    for (const [offset, length, event] of events) {
      const note = event.slice()
      note[0] = now + .09 + offset
      note[3] = node++
      note[5] = previewGroup
      end = Math.max(end, offset + length)
      preview.push(note)
    }
    preview.push([now + .1 + Math.min(end + 1, song.bar * 2), '/n_set', previewGroup, 'k_on', 0])
    preview.sort((a, b) => a[0] - b[0])
    tick()
  }

  setInterval(tick, 25)
  return {
    wake, syncMixers,
    get running() { return running },
    get engine() { return sonic },
    layOut(track) {
      song.lanes[track] = layOutTrack(project().tracks[track], voiceOf(track), beat(), voiceOf(track) ? links(track) : [])
      // A clip that plays keeps its place when its length changes.
      for (const clip of [lanes[track].current, lanes[track].queued]) {
        const saved = clip && project().tracks[track]?.clips[slotOf(clip)]
        if (saved) clip.length = saved.bars
        else if (clip && clip === lanes[track].queued) lanes[track].queued = undefined
        else if (clip) lanes[track].queued ??= null
      }
    },
    tempo() {
      song.bar = beat() * 4
      for (const number of mixers) sonic?.set(910 + number, { beat: beat() })
    },
    knob(track, type, factor) {
      const i = track * knobTypes.length + knobTypes.indexOf(type)
      factors[i] = factor
      sonic?.set(900, { ['k' + i]: factor })
    },
    launch(track, slot) {
      const clip = project().tracks[track]?.clips[slot]
      queue(track, clip && { start: slot * longestClip, length: clip.bars })
      if (clip) wake()
    },
    // A second press makes the same clip play once.
    once(track, slot) {
      const { queued, current } = lanes[track], clip = queued === undefined ? current : queued
      if (!clip || slotOf(clip) !== slot) return false
      return clip.once = true
    },
    stopTrack: track => queue(track, null),
    stopAll() { lanes.forEach((_, track) => queue(track, null)) },
    async halt() {
      player.reset()
      for (const lane of lanes) lane.queued = undefined
      sent = []
      preview = []
      if (!running) return
      running = false
      await sonic.stop()
    },
    // What a track plays now and next: { slot, at, once } with "at" from 0 to 1.
    stateOf(track) {
      const bar = current(), lane = bar?.lanes[track], state = { playing: null, next: undefined }
      if (lane?.clip) {
        const { clip, position } = lane
        state.playing = { slot: slotOf(clip), once: clip.once, at: ((position + (clock() - bar.at) / bar.bar) / clip.length) % 1 }
      }
      const { queued } = lanes[track], later = sent.slice(bar ? 1 : 0).findLast(other => other.lanes[track].clip !== (lane?.clip ?? null))
      const next = queued !== undefined ? queued : later?.lanes[track].clip
      state.next = next ? { slot: slotOf(next), once: next.once } : next
      return state
    },
    // Progress through the block of bars, and the number of bars in it.
    progress() {
      const bar = current()
      if (!bar || bar.lanes.every(lane => !lane.clip)) return { at: 0, steps: project().block }
      return { at: (bar.step + Math.min(1, (clock() - bar.at) / bar.bar)) / bar.steps, steps: bar.steps }
    },
    // Hear the first bar of a synth's first clip.
    async hear(voice) {
      previewSong = voice.song
      if (!await wake() || previewSong !== voice.song) return
      syncMixers()
      const notes = (voice.clips[0]?.notes || []).map(unpackNote), first = Math.min(...notes.map(note => note.at))
      sound(notes.filter(note => note.at < first + 4).map(note =>
        [(note.at - first) * beat(), note.length * beat(), noteEvent(voice, note, beat())]))
    },
    async hearNote(track, note) {
      if (!await wake()) return
      const voice = voiceOf(track)
      if (voice) sound([[0, note.length * beat(), noteEvent(voice, note, beat(), links(track))]])
    }
  }
}
