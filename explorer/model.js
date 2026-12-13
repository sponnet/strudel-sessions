// The data behind the Synth explorer. This file has no page or engine access,
// so the tests can run it directly.
const slotCount = 8, longestClip = 8

// A note has a start and length in beats, a MIDI note number, a level from 0 to
// 1.5 and the settings that differ from the usual ones of its synth.
const unpackNote = ([at, pitch, length, level, extra]) => ({ at, pitch, length, level, extra })

function indexVoices(data) {
  const voices = new Map()
  data.songs.forEach((song, number) => {
    for (const synth of song.synths) {
      const [track, color] = song.tracks[synth.lane]
      voices.set(synth.key, { ...synth, song: number, title: song.title, track, color })
    }
  })
  return voices
}

function newTrack(voice) {
  return {
    synth: voice.key, knobs: {},
    clips: Array.from({ length: slotCount }, (_, i) => {
      const clip = voice.clips[i]
      return clip ? { bars: clip.bars, notes: clip.notes.map(unpackNote) } : null
    })
  }
}

// Another synth plays the same notes with its own usual settings.
function swapVoice(track, voice) {
  track.synth = voice.key
  track.knobs = {}
  for (const clip of track.clips) for (const note of clip?.notes || []) {
    note.extra = note.extra.fine ? { fine: note.extra.fine } : {}
    if (!voice.timing.length) note.length = voice.length
  }
}

// A new note sounds like the nearest one in the clip.
function newNote(clip, voice, at, pitch, length) {
  const near = clip.notes.reduce((best, note) =>
    !best || Math.abs(note.at - at) < Math.abs(best.at - at) ? note : best, null)
  const extra = { ...near?.extra }
  delete extra.fine
  return { at, pitch, length, level: near?.level ?? .8, extra }
}

// The message that starts a note, with a placeholder for the time and node.
function noteEvent(voice, note, beat, links = []) {
  const seconds = note.length * beat, values = { ...voice.base, ...note.extra }
  delete values.fine
  values.amp = voice.full * note.level
  if (voice.pitched) values.freq = 440 * 2 ** ((note.pitch + (note.extra.fine || 0) - 69) / 12)
  if ('dur' in values) values.dur = Math.max(.02, seconds * values.dur)
  for (const key of ['hold', 'bhold']) if (key in values) values[key] = Math.max(0, seconds + values[key])
  return [0, '/s_new', voice.id, 0, 0, 101, ...Object.entries(values).flat(), ...links]
}

// The clip player reads one long song. Every slot has room for the longest clip.
function layOutTrack(track, voice, beat, links) {
  const bars = []
  track?.clips.forEach((clip, slot) => {
    if (!clip) return
    for (const note of [...clip.notes].sort((a, b) => a.at - b.at)) {
      const bar = Math.floor(note.at / 4 + 1e-6)
      if (bar >= clip.bars) continue
      ;(bars[slot * longestClip + bar] ||= []).push({
        event: noteEvent(voice, note, beat, links),
        offset: Math.max(0, note.at - bar * 4) * beat, length: note.length * beat
      })
    }
  })
  return { bars, held: [] }
}

// Read saved work. Drop anything that does not fit this version of the page.
function readProject(text, voices, trackCount) {
  const empty = { bpm: 126, block: 1, tracks: Array(trackCount).fill(null) }
  const number = (value, low, high) => Number.isFinite(value) && value >= low && value <= high
  try {
    const saved = JSON.parse(text)
    if (!saved || !Array.isArray(saved.tracks)) return empty
    const tracks = empty.tracks.map((_, i) => {
      const track = saved.tracks[i]
      if (!voices.has(track?.synth) || !Array.isArray(track.clips)) return null
      const clips = Array.from({ length: slotCount }, (_, slot) => {
        const clip = track.clips[slot]
        if (![1, 2, 4, 8].includes(clip?.bars) || !Array.isArray(clip.notes)) return null
        return { bars: clip.bars, notes: clip.notes.filter(note => note && number(note.at, 0, 32) && number(note.pitch, 0, 127) &&
          number(note.length, 0, 64) && number(note.level, 0, 1.5) && Object.values(note.extra || 0).every(Number.isFinite))
          .map(note => ({ ...note, extra: { ...note.extra } })) }
      })
      const knobs = Object.fromEntries(Object.entries(track.knobs || {}).filter(([, value]) => number(value, 0, 1)))
      return { synth: track.synth, knobs, clips }
    })
    return { bpm: number(saved.bpm, 80, 180) ? saved.bpm : 126, block: [1, 2, 4, 8].includes(saved.block) ? saved.block : 1, tracks }
  } catch { return empty }
}
