// Standard MIDI files (format 0) in an uncompressed ZIP. No audio engine needed.
const clipExport = (() => {
  const ppq = 960, barTicks = 4 * ppq
  const text = s => new TextEncoder().encode(s)
  const drums = { kick: 36, clap: 39, snap: 38, hat: 42, hats: 42, roll: 38,
    snare: 38, crash: 49, tom: 45, knock: 37, grain: 70, clank: 56 }
  const value = (event, key) => {
    const i = event.indexOf(key, 6)
    return i < 0 ? 0 : event[i + 1]
  }
  function notesFor(song, lane, start, bars) {
    const track = song.lanes[lane]
    const notes = []
    function add({ at, offset, event, length }) {
      const time = at - start + offset / song.bar
      const on = Math.max(0, Math.round(time * barTicks))
      const off = Math.min(bars * barTicks, Math.max(on + 1, Math.round((time + length / song.bar) * barTicks)))
      if (off <= on) return
      const freq = value(event, 'freq')
      const drum = drums[event[2].replace(/^(ar|fg|st|sa|m)/, '')]
      const key = drum ?? (freq > 0 ? Math.round(69 + 12 * Math.log2(freq / 440)) : 60)
      const velocity = Math.max(1, Math.min(127, Math.round(value(event, 'amp') * 127)))
      notes.push([on, drum ? 9 : 0, Math.max(0, Math.min(127, key)), velocity, off])
    }
    song.carried(lane, start).forEach(add)
    for (let i = start; i < start + bars; i++) track.bars[i]?.forEach(add)
    // A MIDI note-off also stops a retrigger on the same channel and key.
    notes.sort((a,b) => a[0]-b[0] || a[1]-b[1] || a[2]-b[2])
    const last = new Map(), result = []
    for (const note of notes) {
      const key = note[1] * 128 + note[2], prev = last.get(key)
      if (prev?.[0] === note[0]) {
        prev[3] = Math.max(prev[3], note[3])
        prev[4] = Math.max(prev[4], note[4])
        continue
      }
      if (prev) prev[4] = Math.min(prev[4], note[0])
      last.set(key, note)
      result.push(note)
    }
    return result
  }

  function variable(n) {
    const bytes = [n & 127]
    while ((n >>>= 7)) bytes.unshift(128 | (n & 127))
    return bytes
  }
  function midi(notes, name, bar, bars) {
    const label = text(name), tempo = Math.round(bar * 250000)
    const body = [0,255,3,...variable(label.length),...label,
      0,255,81,3,tempo >>> 16,tempo >>> 8,tempo,
      0,255,88,4,4,2,24,8]
    const events = notes.flatMap(([on, channel, key, velocity, off]) =>
      [[on,144+channel,key,velocity], [off,128+channel,key,0]])
    events.sort((a,b) => a[0]-b[0] || a[1]-b[1])
    let previous = 0
    for (const [tick,status,key,velocity] of events) {
      body.push(...variable(tick - previous),status,key,velocity)
      previous = tick
    }
    body.push(...variable(bars * barTicks - previous),255,47,0)
    const file = new Uint8Array(22 + body.length)
    file.set([...text('MThd'),0,0,0,6,0,0,0,1,ppq >>> 8,ppq,...text('MTrk')])
    new DataView(file.buffer).setUint32(18,body.length)
    file.set(body,22)
    return file
  }

  function files(song, tracks, bars, selected) {
    const entries = []
    tracks.forEach(({ name }, lane) => {
      if (selected && lane !== selected.lane) return
      const seen = new Set()
      const prefix = String(lane+1).padStart(2,'0') + '-' + name.replace(/[^a-z0-9_-]+/gi,'-')
      for (let start = selected?.start ?? 0; start < song.bars; start += bars) {
        const notes = notesFor(song,lane,start,bars)
        const signature = JSON.stringify(notes)
        if (notes.length && !seen.has(signature)) {
          seen.add(signature)
          const label = prefix + '-bar-' + String(start+1).padStart(3,'0') + '-' + bars + 'bar'
          entries.push({ name: label+'.mid', data: midi(notes,label,song.bar,bars) })
        }
        if (selected) break
      }
    })
    return entries
  }

  function crc32(bytes) {
    let crc = -1
    for (const byte of bytes) {
      crc ^= byte
      for (let i=0; i<8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
    }
    return ~crc
  }
  const u16 = n => [n,n >>> 8]
  const u32 = n => [...u16(n),...u16(n >>> 16)]
  function archive(entries) {
    const parts = [], directory = []
    let offset = 0, size = 0
    for (const { name, data } of entries) {
      const path = text(name)
      // Shared ZIP fields: version, flags, store, DOS epoch, checksum and sizes.
      const fields = [20,0,0,0,0,0,0,0,33,0,...u32(crc32(data)),
        ...u32(data.length),...u32(data.length),...u16(path.length),0,0]
      const header = Uint8Array.of(80,75,3,4,...fields,...path)
      const record = Uint8Array.of(80,75,1,2,20,0,...fields,0,0,0,0,0,0,0,0,0,0,...u32(offset),...path)
      parts.push(header,data)
      directory.push(record)
      size += record.length
      offset += header.length + data.length
    }
    const end = Uint8Array.of(80,75,5,6,0,0,0,0,...u16(entries.length),...u16(entries.length),
      ...u32(size),...u32(offset),0,0)
    return new Blob([...parts,...directory,end], {type:'application/zip'})
  }
  return { files, archive }
})();
