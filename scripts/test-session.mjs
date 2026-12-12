import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { runInThisContext } from 'node:vm'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'

// Run the actual browser worker with the same isolation as the homepage.
if (!isMainThread) {
  globalThis.self = globalThis
  globalThis.close = () => {}
  globalThis.postMessage = (data, transfer) => parentPort.postMessage(data, transfer)
  globalThis.importScripts = (...paths) => {
    for (const path of paths) {
      const filename = resolve(workerData, path)
      runInThisContext(readFileSync(filename, 'utf8'), { filename })
    }
  }
  parentPort.on('message', data => self.onmessage({ data }))
  importScripts('session.js')
}

export async function testSession(slug, compiled, duration, notes) {
  const worker = new Worker(new URL(import.meta.url), {
    workerData: resolve('dist', slug), stdout: true, stderr: true
  })
  const receive = () => once(worker, 'message', { signal: AbortSignal.timeout(20000) })
  try {
    const [data] = await receive()
    assert(!data.error, data.error)
    const { score, defs, seek } = data
    assert.deepEqual(defs, compiled, slug + ' instruments differ from the studio')
    assert.equal(score.duration, duration)
    assert.equal(score.events[1][2], 'ar_mix')
    assert.equal(score.events.length, notes.length + score.setupCount)
    for (const [i, [start, voice]] of notes.entries()) {
      const event = score.events[i + score.setupCount]
      assert.equal(event[0], start)
      assert.equal(event[2], voice)
    }
    if (slug === 'feeling-good') {
      assert.equal(duration, 203)
      assert.equal(score.pickup, score.bar / 2)
      // The midpoint impact in the second build must leave room for the pulse.
      const downbeat = bar => Number((score.pickup + bar * score.bar).toFixed(6))
      const starts = voice => notes.filter(row => row[1] === voice).map(row => row[0])
      // Check the actual score output. A malformed velocity pattern can silently
      // remove an entire layer even when its synth compiles successfully.
      const brass = new Set(starts('fghorn'))
      assert(brass.has(downbeat(8)) && brass.has(downbeat(8.25)), 'Missing brass answer')
      const layers = starts('fgedge')
      assert(layers.filter(t => t === downbeat(87)).length > layers.filter(t => t === downbeat(33)).length,
        'Missing the additional detuned layer in drop 2')
      const kicks = starts('fgkick')
      assert.equal(kicks[0], downbeat(33))
      assert.equal(kicks.find(t => t >= downbeat(49)), downbeat(87))
      assert(starts('fghit').includes(downbeat(79)))
      assert(starts('fgpulse').includes(downbeat(79)))
      assert(seek)
      worker.postMessage(4)
      const [reply] = await receive()
      assert(reply.held.some(e => e[2] === 'fgvoice'), 'Seek lost the sustained lead')
    }
    if (slug === 'les-grandes-marches') {
      assert(seek)
      const start = score.events.find(e => e[2] === 'mstring')[0] + .1
      worker.postMessage(start)
      const [reply] = await receive()
      assert.equal(reply.start, start)
      assert(reply.held.some(e => e[2] === 'mstring'), 'Seek lost a sustained Moderat string')
    }
  } finally {
    await worker.terminate()
  }
}
