// Rename a compiled synth and move it to other buses. The compiler only allows
// buses up to 63 and one mixer, which is too little for six songs at once.
export function moveSynth(bytes, name, busFor) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const text = new TextDecoder()
  let at = 10
  const int = () => { at += 4; return data.getInt32(at - 4) }
  const string = () => { const size = data.getUint8(at); at += size + 1; return text.decode(bytes.subarray(at - size, at)) }
  string()
  const constantsAt = at, constants = Array.from({ length: int() }, () => { at += 4; return data.getFloat32(at - 4) })
  const controlsAt = at
  const controls = int()
  at += 4 * controls
  for (let i = int(); i--;) { string(); at += 4 }
  const body = bytes.slice(controlsAt), bodyView = new DataView(body.buffer)
  for (let i = int(); i--;) {
    const kind = string(), rate = data.getUint8(at++), inputs = int(), outputs = int()
    at += 2
    if (['In', 'Out', 'ReplaceOut'].includes(kind)) {
      if (int() !== -1) throw Error('Expected a fixed bus in ' + name)
      const bus = constants[int()], next = busFor(kind, rate === 2, bus)
      if (!Number.isInteger(next)) throw Error('No bus for ' + kind + ' ' + bus + ' in ' + name)
      let index = constants.indexOf(next)
      if (index < 0) index = constants.push(next) - 1
      bodyView.setInt32(at - 4 - controlsAt, index)
      at += 8 * (inputs - 1)
    } else at += 8 * inputs
    at += outputs
  }
  const title = new TextEncoder().encode(name)
  const head = new Uint8Array(10 + 1 + title.length + 4 + 4 * constants.length), view = new DataView(head.buffer)
  head.set(bytes.subarray(0, 10))
  head[10] = title.length
  head.set(title, 11)
  view.setInt32(11 + title.length, constants.length)
  constants.forEach((value, i) => view.setFloat32(15 + title.length + 4 * i, value))
  if (constantsAt !== 11 + bytes[10]) throw Error('Invalid synth ' + name)
  return Buffer.concat([head, body])
}
