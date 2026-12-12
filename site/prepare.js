// Each track runs in its own worker so Strudel cannot overwrite the previous
// track's pattern registry or stall the player while evaluating a new score.
async function prepare(runtime, compiler, text, bank) {
  try {
    const score = await runtime.makeScore(text, runtime.defaults)
    const voices = compiler.splitBank(bank)
    const defs = {}
    for (const [name, source] of Object.entries(voices)) {
      defs[name] = compiler.compile(name, source).bytes
    }
    const seek = Boolean(runtime.forPlayback)
    self.postMessage({ score, defs, seek }, Object.values(defs).map(bytes => bytes.buffer))
    if (!seek) return self.close()

    // A seek into a sustained string or glide can require extra startup notes.
    // Send only those events and leave the full performance intact.
    self.onmessage = ({ data: start }) => {
      const next = runtime.forPlayback(score, start)
      self.postMessage({ start, held: next.events.slice(score.setupCount, next.setupCount) })
    }
  } catch (error) {
    self.postMessage({ error: error.message || String(error) })
  }
}
