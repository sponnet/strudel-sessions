// Live knobs for the synths. This runs on the page and in the compiler worker.
//
// The engine queues notes about two seconds ahead, so changing note values is
// too slow for a hardware knob. Each knob owns a control bus instead. The
// mixer writes the bus, and every note multiplies its own score value by it.
// At 1 a knob leaves the score unchanged. Synth sources need no extra code.
const liveKnobs = (() => {
  const types = {
    cut: { label: 'Cut', name: 'Cutoff', range: 8 },
    res: { label: 'Res', name: 'Resonance', range: 4 },
    decay: { label: 'Decay', name: 'Decay', range: 3 },
    accent: { label: 'Accent', name: 'Accent', top: 1.5 },
    bite: { label: 'Bite', name: 'Bite', top: 2 },
    send: { label: 'Send', name: 'Effect send', top: 2 },
    level: { label: 'Level', name: 'Level', top: 2 }
  }
  // Buses 28 and 29 belong to voices(). The compiler allows buses up to 63.
  const firstBus = 30, lastBus = 63
  const knobs = trackKnobs.lanes.flatMap(([, list], lane) => list.map(type => ({ lane, type })))
  knobs.forEach((knob, i) => {
    knob.bus = firstBus + i
    knob.control = 'knob' + knob.bus
    knob.id = 'track' + knob.lane + '.' + knob.type
  })
  if (firstBus + knobs.length - 1 > lastBus) throw Error('Use at most ' + (lastBus - firstBus + 1) + ' track knobs.')
  // A lane can list a third group of synths, which belong to it without knobs.
  const lanesOf = name => trackKnobs.lanes.flatMap(([voices, , fixed = []], lane) =>
    voices.includes(name) || fixed.includes(name) ? [lane] : [])
  const typesOf = name => [...new Set(trackKnobs.lanes.flatMap(([voices, list]) => voices.includes(name) ? list : []))]

  // Wrap a synth without editing it. The inner synth() call receives scaled
  // controls, and local filter helpers narrow their bandwidth for resonance.
  function wrap(name, source) {
    const defaults = '...(()=>{let found;const synth=(n,controls)=>{found=controls};' + source + '\n;return found})()'
    if (name === 'ar_mix') {
      const writes = []
      for (let i = 0; i < knobs.length; i += 8) {
        const group = knobs.slice(i, i + 8)
        writes.push('replaceKR(' + group[0].bus + ',[' + group.map(k => 'smoother(q.' + k.control + ',.02)') + ']);')
      }
      return 'synth("ar_mix",{' + defaults + ',' + knobs.map(k => k.control + ':1') + '},q=>{' +
        writes.join('') + 'const synth=(n,controls,build)=>build(q);' + source + '\n})'
    }
    const used = typesOf(name)
    if (!used.length) return source
    const filter = /\brlpf\s*\(/.test(source) ? 'rlpf' : /\bbp\s*\(/.test(source) ? 'bp' : ''
    const extra = used.filter(type => type !== 'res' || filter)
    const has = type => extra.includes(type)
    const scale = (key, type) => 'if(' + JSON.stringify(key) + ' in q)p.' + key + '=q.' + key + '*q.k_' + type + ';'
    let controls = ''
    // Stay below Nyquist, but never limit a cutoff that the score sets higher.
    if (has('cut')) controls += 'if("cut" in q)p.cut=min(q.cut*q.k_cut,max(q.cut,12000));'
    if (has('decay')) controls += 'if("dec" in q)p.dec=q.dec*q.k_decay;else ' + scale('dur', 'decay')
    if (has('accent')) controls += scale('accent', 'accent')
    if (has('bite')) controls += scale('bite', 'bite')
    if (has('send')) controls += scale('send', 'send')
    if (has('level')) controls += scale('amp', 'level')
    const hz = has('cut') ? 'typeof hz==="number"?hz:min(hz,20000)' : 'hz'
    const q = helper => has('res') && helper === filter ? 'max(.02,width/q.k_res)' : 'width'
    return 'synth(' + JSON.stringify(name) + ',{' + defaults + ',' + extra.map(type => 'k_' + type + ':1,').join('') + 'k_on:1},q=>{' +
      'const p={...q};' + controls +
      'const raw={lp,hp,bp,rlpf,out},on=smoother(q.k_on,.03);{' +
      // Session mode fades held notes with k_on when a clip loops or changes.
      'const out=(bus,x)=>raw.out(bus,x*on);' +
      'const limit=hz=>Array.isArray(hz)?hz.map(limit):' + hz + ';' +
      'const lp=(x,hz)=>raw.lp(x,limit(hz)),hp=(x,hz)=>raw.hp(x,limit(hz));' +
      'const bp=(x,hz,width=.7)=>raw.bp(x,limit(hz),' + q('bp') + ');' +
      'const rlpf=(x,hz,width=.7)=>raw.rlpf(x,limit(hz),' + q('rlpf') + ');' +
      'const synth=(n,controls,build)=>build(Object.freeze(p));' + source + '\n}})'
  }

  function laneOf(event, index, score) {
    const name = event[2], at = event.indexOf('freq', 6)
    return trackKnobs.route?.(name, score.lengths?.[index] ?? 0, at < 0 ? 0 : event[at + 1], score.bar) ?? lanesOf(name)[0]
  }

  // Point every queued note at its knobs. "c30" maps a control to bus 30.
  function mapEvents(score, values) {
    const first = score.setupCount || 0
    const events = score.events.map((event, index) => {
      if (event[1] !== '/s_new') return event
      const name = event[2]
      if (name === 'ar_mix') return [...event, ...Object.entries(values).flat()]
      if (index < first) return event
      const lane = laneOf(event, index, score)
      const keys = controls[name]
      const links = knobs.filter(k => k.lane === lane && keys?.includes('k_' + k.type))
        .flatMap(k => ['k_' + k.type, 'c' + k.bus])
      return links.length ? [...event, ...links] : event
    })
    return { ...score, events }
  }

  const controls = {}
  const base = PatchTools
  PatchTools = {
    ...base,
    compile(name, source, keys) {
      // Parse the original first, so that errors point to the visible source.
      const found = Object.keys(base.splitBank(source))
      if (found.length !== 1 || found[0] !== name) {
        throw Error('This editor expects a single definition named ' + name + '.')
      }
      // Resonance depends on the filters in use and may come and go in an edit.
      const patch = base.compile(name, wrap(name, source), keys?.filter(key => !key.startsWith('k_')))
      controls[name] = patch.keys
      return patch
    }
  }
  return { types, knobs, mapEvents, laneOf, controlsOf: name => controls[name] }
})()
