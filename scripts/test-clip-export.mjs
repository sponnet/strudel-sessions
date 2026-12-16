import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const load = name => readFileSync(new URL('../studio/' + name + '.js', import.meta.url), 'utf8')
const { indexClips, clipExport } = Function(load('clips') + '\n' + load('clip-export') +
  '\nreturn { indexClips, clipExport }')()

const event = (t, key, freq) => [t, '/s_new', key, 0, 0, 101, 'freq', freq, 'amp', .5]
const song = indexClips({
  bar: 2, pickup: 1, lengths: [4, .25, .25, .25],
  events: [event(1,'pad',440), event(1.5,'stkick',49), event(3.500001,'stkick',49), event(7,'pad',220)]
}, e => e[2] === 'pad' ? 0 : 1, 2, () => ['dur'])
const tracks = [{ name: 'Pad' }, { name: 'Kick' }]
const files = clipExport.files(song, tracks, 1)
assert.equal(files.length, 3, 'Deduplicate carried notes and repeated kicks')
assert.deepEqual(clipExport.files(song, tracks, 1, { lane: 0, start: 2 }), [])
const single = clipExport.files(song, tracks, 1, { lane: 0, start: 1 })
assert.equal(single.length, 1)
assert.match(single[0].name, /bar-002/)
assert(Buffer.from(single[0].data).includes(Buffer.from([144,69,64])))
assert(Buffer.from(files[2].data).includes(Buffer.from([153,36,64])))
for (const bars of [1,2,4,8]) {
  for (const { data } of clipExport.files(song, tracks, bars)) {
    const bytes = Buffer.from(data)
    assert.equal(bytes.toString('ascii', 0, 4), 'MThd')
    assert.equal(bytes.readUInt32BE(18), bytes.length - 22)
    let pos = 22, ticks = 0
    const variable = () => {
      let n = 0, b
      do {
        b = bytes.readUInt8(pos++)
        n = n * 128 + (b & 127)
      } while (b & 128)
      return n
    }
    while (pos < bytes.length) {
      ticks += variable()
      if (bytes[pos++] === 255) {
        const type = bytes[pos++], length = variable()
        if (type === 81) assert.equal(bytes.readUIntBE(pos,3),500000)
        pos += length
      } else pos += 2
    }
    assert.equal(ticks, bars * 4 * bytes.readUInt16BE(12))
    assert.equal(pos, bytes.length)
  }
}
const zip = Buffer.from(await clipExport.archive(files).arrayBuffer())
assert.equal(zip.readUInt16LE(zip.length-12),files.length)
assert.equal(zip.toString('ascii',zip.readUInt32LE(zip.length-6)).slice(0,2),'PK')
