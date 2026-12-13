// Use an Akai APC as a clip launcher. The page says what each pad shows and does.
// Note numbers and colors come from the Akai communication protocols. Blinking
// in the hardware follows an external clock, so flash the lights from here.
function createPads({ colors, clipState, sceneState, stopState, launch, launchScene, stopLane, stopAll, play, move }) {
  const models = [
    { test: /apc\s*mini.*mk\s*(2|ii)/i, rows: 8, rgb: true, track: 100, scene: 112, shift: 122, arrows: [4, 5, 6, 7], stopAll: 119 },
    { test: /apc\s*mini/i, rows: 8, rgb: false, track: 64, scene: 82, shift: 98, arrows: [0, 1, 2, 3], stopAll: 89 },
    { test: /apc\s*key\s*25.*mk\s*(2|ii)/i, rows: 5, rgb: true, track: 64, scene: 82, shift: 98, arrows: [0, 1, 2, 3], stop: 81, play: 91 },
    { test: /apc\s*key\s*25/i, rows: 5, rgb: false, track: 64, scene: 82, shift: 98, arrows: [0, 1, 2, 3], stop: 81, play: 91 }
  ]
  // The second port of these controllers carries the keys or the note mode.
  const modelOf = name => /\b(notes|keys|port 2)\b|MIDI(IN|OUT)2/i.test(name || '') ? null :
    models.find(model => model.test.test(name || ''))
  let devices = [], shift = false

  // Palette entries with full saturation: [hue, velocity].
  const palette = [[0, 5], [20, 9], [37, 96], [60, 13], [100, 17], [120, 21], [156, 33], [200, 37], [220, 41], [240, 45], [260, 49], [300, 53], [340, 57], [360, 5]]
  function colorOf(hex, taken) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.trim().slice(i, i + 2), 16) / 255)
    const high = Math.max(r, g, b), range = high - Math.min(r, g, b)
    if (range < .2 && !taken.includes(3)) return 3
    const hue = 60 * (high === r ? ((g - b) / range + 6) % 6 : high === g ? (b - r) / range + 2 : (r - g) / range + 4)
    return palette.filter(entry => !taken.includes(entry[1]))
      .reduce((best, entry) => Math.abs(entry[0] - hue) < Math.abs(best[0] - hue) ? entry : best)[1]
  }
  // Give each track its own color. Neighbors can have almost the same hue.
  let shownColors = '', velocities = []
  function matchColors() {
    const list = colors()
    if (list.join() === shownColors) return
    shownColors = list.join()
    velocities = []
    for (const color of list) velocities.push(color ? colorOf(color, velocities) : 0)
  }

  function send(device, channel, note, velocity) {
    const value = channel << 8 | velocity
    if (device.sent.get(note) === value) return
    device.sent.set(note, value)
    try { device.output.send([0x90 | channel, note, velocity]) } catch { /* The cable was pulled. A port event follows. */ }
  }
  function light(device, flash) {
    const { rows, rgb, track, scene: sceneNote } = device.model
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < 8; column++) {
        const note = (rows - 1 - row) * 8 + column
        const state = column < velocities.length ? clipState(column, row) : ''
        const on = state === 'playing' || state === 'queued' && flash
        // RGB pads: channel 6 is full brightness and channel 1 is 25%.
        if (rgb) send(device, on ? 6 : state === 'clip' ? 1 : 0, note, on || state === 'clip' ? velocities[column] : 0)
        else send(device, 0, note, on ? 1 : state === 'clip' ? 5 : 0)
      }
      const state = sceneState(row)
      send(device, 0, sceneNote + row, state === 'playing' || state === 'queued' && flash ? 1 : 0)
    }
    for (let column = 0; column < 8; column++) {
      const state = column < velocities.length ? stopState(column) : ''
      send(device, 0, track + column, state === 'playing' || state === 'queued' && flash ? 1 : 0)
    }
  }

  return {
    get rows() { return Math.min(8, ...devices.map(device => device.model.rows)) },
    get names() { return devices.map(device => device.output.name) },
    connect(outputs) {
      // Forget what was sent. A controller that returns starts dark.
      devices = outputs.flatMap(output => {
        const model = modelOf(output.name)
        return model ? [{ output, model, sent: new Map() }] : []
      })
    },
    light(flash) {
      if (!devices.length) return
      matchColors()
      for (const device of devices) light(device, flash)
    },
    dark() {
      for (const device of devices) {
        for (const note of device.sent.keys()) send(device, 0, note, 0)
      }
      devices = []
    },
    // Returns true when the message came from a pad or button of the controller.
    message(input, data) {
      const model = modelOf(input.name)
      if (!model || !data || data.length < 3) return false
      const kind = data[0] >> 4
      if (kind !== 8 && kind !== 9) return false
      // Pads and buttons use channel 0. The other channels are keys and drum mode.
      if (data[0] & 15) return true
      const note = data[1], down = kind === 9 && data[2] > 0
      if (note === model.shift) shift = down
      if (!down || note === model.shift) return true
      const button = note - model.track, row = note - model.scene
      if (note < model.rows * 8) launch(note % 8, model.rows - 1 - (note >> 3))
      else if (note === model.stop || shift && note === model.stopAll) stopAll()
      else if (note === model.play) play()
      else if (button >= 0 && button < 8) {
        if (!shift) { if (button < colors().length) stopLane(button) }
        else {
          const rows = [-model.rows, model.rows, -1, 1][model.arrows.indexOf(button)]
          if (rows) move(rows)
        }
      } else if (row >= 0 && row < model.rows && !shift) launchScene(row)
      return true
    }
  }
}
