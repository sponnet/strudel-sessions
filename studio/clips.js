// Turn a score into looping clips. A clip is one track over one or more bars.
// This file has no page or engine access, so the tests can run it directly.

// Notes that ring at least this long past their bar are cut when a clip loops
// or changes. Shorter tails ring out, like a note-off in a sampler.
const clipTail = .4

function indexClips(score, laneOf, laneCount, controlsOf) {
  const { bar } = score, pickup = score.pickup || 0
  const lanes = Array.from({ length: laneCount }, () => ({ bars: [], held: [] }))
  let bars = 0
  score.events.forEach((event, index) => {
    const length = score.lengths[index]
    // A seek can add copies of sounding notes with length 0. Skip those.
    if (event[1] !== '/s_new' || event[2] === 'ar_mix' || !(length > 0)) return
    const at = Math.floor((event[0] - pickup) / bar + .002)
    const lane = lanes[laneOf(event, index, score)]
    if (!lane) return
    const note = { event, length, at, offset: event[0] - pickup - at * bar }
    // A pickup note has no clip, but it can still sound in the first bars.
    if (at >= 0) (lane.bars[at] ||= []).push(note)
    if (note.offset + length > bar + clipTail && controlsOf(event[2])?.includes('dur')) lane.held.push(note)
    bars = Math.max(bars, at + 1)
  })
  // Notes from earlier bars that still sound when the given bar starts.
  const carried = (lane, start) => lanes[lane].held.filter(note =>
    note.at < start && note.at * bar + note.offset + note.length > start * bar + clipTail)
  const has = (lane, start, length) => {
    for (let i = start; i < Math.min(bars, start + length); i++) if (lanes[lane].bars[i]) return true
    return start < bars && carried(lane, start).length > 0
  }
  return { bar, pickup, bars, lanes, carried, has }
}

// Start a held note part of the way through.
function resumeNote({ event, length }, elapsed, controls) {
  const note = event.slice()
  const set = (key, change) => {
    const i = note.indexOf(key, 6)
    if (i < 0) note.push(key, change())
    else note[i + 1] = change(note[i + 1])
  }
  set('dur', () => Math.max(.05, length - elapsed))
  if (controls.includes('atk')) set('atk', (attack = 0) => Math.max(.03, attack - elapsed))
  if (controls.includes('offset')) {
    const speed = note.indexOf('speed', 6)
    set('offset', (offset = 0) => offset + elapsed * (speed < 0 ? 1 : note[speed + 1]))
  }
  return note
}

// Each track has two groups. A clip's held notes play in one, and the next pass
// uses the other, so the old notes can fade without touching the new ones.
function createClipPlayer(laneCount, controlsOf, firstGroup = 2000) {
  const lanes = Array.from({ length: laneCount }, () => ({ current: null, queued: undefined, position: 0, side: 0 }))
  const groupOf = (lane, side) => firstGroup + lane * 2 + side
  let id = 10000, count = 0
  return {
    lanes,
    groups: lanes.flatMap((_, lane) => [0, 1].map(side => [0, '/g_new', groupOf(lane, side), 0, 101])),
    // Return the events for the bar that starts at `at`, and the tracks that changed.
    // Queued clips wait for the next block of `block` bars, so long clips stay
    // together. The first clip after silence starts a new block right away.
    nextBar(song, at, block = 1) {
      const events = [], changed = []
      if (lanes.every(lane => !lane.current)) count = 0
      const step = count++ % block
      lanes.forEach((lane, i) => {
        let restart = false
        if (lane.queued !== undefined && !step) {
          lane.current = lane.queued
          lane.queued = undefined
          lane.position = 0
          restart = true
          changed.push(i)
        } else if (lane.current && ++lane.position >= lane.current.length) {
          lane.position = 0
          restart = true
          // A clip that plays once leaves its track silent.
          if (lane.current.once) {
            lane.current = null
            changed.push(i)
          }
        }
        if (restart) {
          const old = groupOf(i, lane.side)
          events.push([at, '/n_set', old, 'k_on', 0], [at + .08, '/g_freeAll', old])
          lane.side = 1 - lane.side
        }
        if (!lane.current) return
        const group = groupOf(i, lane.side), index = lane.current.start + lane.position
        if (restart) {
          for (const note of song.carried(i, index)) {
            const event = resumeNote(note, index * song.bar - note.at * song.bar - note.offset, controlsOf(note.event[2]))
            event[0] = at
            event[3] = id++
            event[5] = group
            events.push(event)
          }
        }
        for (const { event, offset, length } of song.lanes[i].bars[index] || []) {
          const copy = event.slice()
          copy[0] = at + offset
          copy[3] = id++
          if (offset + length > song.bar + clipTail) copy[5] = group
          events.push(copy)
        }
      })
      // The sort is stable, so a cut stays ahead of new notes on the same beat.
      // In silence the next clip has no block to wait for.
      const silent = lanes.every(lane => !lane.current)
      return { events: events.sort((a, b) => a[0] - b[0]), changed, step: silent ? 0 : step, steps: silent ? 1 : block }
    },
    reset() {
      for (const lane of lanes) Object.assign(lane, { current: null, position: 0, side: 0 })
    }
  }
}
