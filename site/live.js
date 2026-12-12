// One audio context survives track changes, including automatic transitions
// where there is no new user gesture to unlock audio.
export class LiveSession {
  constructor(engineUrl, onEnded, onError) {
    this.context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
    this.defs = {}
    this.queue = Promise.resolve()
    this.ready = Promise.all([this.context.resume(), import(engineUrl)]).then(async () => {
      if (this.closed) return
      this.engine = await globalThis.makeSonic({
        audioContext: this.context, defs: this.defs, onEnded, onError,
        scsynthOptions: { randomSeed: 32174, maxWireBufs: 512 }
      })
    })
  }

  time() {
    return this.engine.time()
  }

  pause() {
    return this.context.suspend()
  }

  resume() {
    return this.context.resume()
  }

  // Serialise bank replacements. A newer selection cancels any in-flight
  // worker and prevents the previous selection from starting late.
  play(slug, at) {
    this.request?.abort()
    const request = this.request = new AbortController()
    const { signal } = request
    if (this.context.state === 'suspended' && this.engine) {
      // Don't let the frozen chord leak out before a seek or a track change.
      const gain = this.engine.output.gain
      gain.cancelScheduledValues(this.context.currentTime)
      gain.value = 0
    }
    const resume = this.context.resume()
    const job = this.queue.then(async () => {
      if (signal.aborted) return
      const switching = slug !== this.slug
      const [bank] = await Promise.all([
        switching ? this.load(slug, signal) : null, resume, this.ready
      ])
      if (signal.aborted) return
      const engine = this.engine
      if (bank) {
        const { defs, score, seek } = bank
        // Every bank has its own ar_mix and some instrument names overlap.
        // Register their names before replacing the definitions on the DSP.
        Object.assign(this.defs, defs)
        for (const [name, bytes] of Object.entries(defs)) {
          if (signal.aborted) return
          await engine.replaceSynth(name, bytes)
        }
        this.score = score
        this.seek = seek
        this.slug = slug
      }
      const start = Math.round(at * 1e6) / 1e6
      const score = await this.atPosition(start, signal)
      if (signal.aborted) return
      await engine.play(score, start)
      return score.duration
    })
    this.queue = job.catch(() => {})
    return job
  }

  async load(slug, signal) {
    this.slug = null
    this.worker?.terminate()
    this.worker = new Worker('./' + slug + '/session.js')
    const [data] = await Promise.all([this.receive(signal), this.engine?.stop()])
    if (!data.seek) {
      this.worker.terminate()
      this.worker = null
    }
    return data
  }

  receive(signal, start) {
    const worker = this.worker
    return new Promise((resolve, reject) => {
      const cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
      const done = (error, value) => {
        worker.onmessage = worker.onerror = null
        signal.removeEventListener('abort', cancel)
        if (error) reject(Error(error))
        else resolve(value)
      }
      worker.onerror = event => done(event.message || 'Could not load the score.')
      worker.onmessage = ({ data }) => {
        // A superseded seek may still be in the worker's message queue.
        if (data.error || data.start === start) done(data.error, data)
      }
    })
  }

  async atPosition(start, signal) {
    const score = this.score
    if (!this.seek || !start) return score
    const reply = this.receive(signal, start)
    this.worker.postMessage(start)
    const { held } = await reply
    if (!held.length) return score
    const { events, setupCount } = score
    return {
      ...score, setupCount: setupCount + held.length,
      events: [...events.slice(0, setupCount), ...held, ...events.slice(setupCount)]
    }
  }

  close() {
    this.closed = true
    this.request?.abort()
    this.worker?.terminate()
    this.ready.then(() => this.engine?.dispose())
      .finally(() => this.context.close())
      .catch(error => console.warn('Audio shutdown', error))
  }
}
