// The knobs beside each track, in track order: [synths in the lane, knobs].
const trackKnobs = {
  lanes: [
    [['arwater', 'arpearl', 'arglass'], ['cut', 'res', 'send', 'level']],
    [['arstack'], ['cut', 'res', 'send', 'level']],
    [['arstack', 'arcall'], ['cut', 'res', 'send', 'level']],
    [['arveil', 'arwhoop', 'arglow'], ['cut', 'send', 'level']],
    [['ardrone', 'arbase', 'arhold', 'arfall', 'arglow'], ['level']],
    [['arkick'], ['bite', 'level']],
    [['arhat', 'arsnap', 'artom', 'argrain'], ['cut', 'decay', 'level']],
    [['arjet', 'arsky', 'arsweep'], ['cut', 'send', 'level']]
  ],
  // Two synths appear in two lanes. Follow the split in the track view.
  route(name, length, freq, bar) {
    if (name === 'arstack') return length < bar * .095 ? 1 : 2
    if (name === 'arglow') return freq < 120 ? 4 : 3
  }
}
