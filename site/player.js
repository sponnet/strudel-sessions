import { LiveSession } from './live.js'

const get = id => document.getElementById(id)
const panel = document.querySelector('.player')
const about = document.querySelector('dialog')
const bar = get('position')
const tracks = [...document.querySelectorAll('.covers article')].map(card => {
  const duration = card.querySelector('time').textContent
  const [minutes, seconds] = duration.split(':').map(Number)
  return {
    card, button: card.querySelector('.listen'), link: card.querySelector('.studio'),
    name: card.querySelector('h2').textContent, artist: card.querySelector('p').textContent,
    duration, seconds: minutes * 60 + seconds
  }
})
let current = -1
let continuous = false
let session, opener, frame
let state = 'idle', cursor = 0, dragging = false, change = 0
const clock = seconds => Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2, '0')

document.querySelector('.about').onclick = () => about.showModal()
about.addEventListener('click', event => {
  if (event.target !== about) return
  const rect = about.getBoundingClientRect()
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) about.close()
})

function icon(button, playing, name) {
  button.querySelector('use').setAttribute('href', playing ? '#pause' : '#play')
  button.setAttribute('aria-label', (playing ? 'Pause ' : 'Play ') + name)
}
function update(next) {
  state = next
  const active = state === 'playing' || state === 'starting'
  tracks.forEach(({ button, card, name }, index) => {
    card.classList.toggle('is-playing', index === current && active)
    icon(button, index === current && active, name)
  })
  icon(get('toggle'), active, tracks[current]?.name || 'track')
  icon(get('all'), active && continuous, 'all')
  get('all').querySelector('span').textContent = active && continuous ? 'Pause all' : 'Play all'
  panel.dataset.state = state
  get('artist').textContent = state === 'starting' ? 'Starting synths…' : tracks[current]?.artist || ''
  cancelAnimationFrame(frame)
  if (state === 'playing') tick()
}
function progress(at) {
  const track = tracks[current]
  bar.max = track.seconds
  bar.value = at
  get('elapsed').textContent = clock(at)
  bar.setAttribute('aria-valuetext', clock(at) + ' of ' + track.duration)
  get('crop').setAttribute('width', 900 * at / track.seconds)
}
function tick() {
  if (!dragging) {
    cursor = session.time()
    progress(cursor)
  }
  frame = requestAnimationFrame(tick)
}
function release() {
  change++
  session?.close()
  session = null
}
function failed(error) {
  console.error('Live playback failed', error)
  release()
  update('idle')
  get('notice').textContent = 'Could not start live audio. Press Play to retry or open the studio.'
}
function ended() {
  if (state !== 'playing') return
  if (continuous && current + 1 < tracks.length) start(current+1)
  else {
    continuous = false
    release()
    update('idle')
    cursor = 0
    progress(cursor)
  }
}
async function start(index, at = 0) {
  const id = ++change
  const track = tracks[index]
  current = index
  cursor = at
  dragging = false
  get('notice').textContent = ''
  get('current').href = track.link.href
  get('track').textContent = track.name
  get('duration').textContent = track.duration
  get('thumbnail').src = track.card.querySelector('img').src
  get('thumbnail').style.background = getComputedStyle(track.card).getPropertyValue('--base')
  get('wave').setAttribute('d', track.card.dataset.wave)
  panel.hidden = false
  progress(at)
  update('starting')
  try {
    if (!session) {
      const live = new LiveSession(panel.dataset.engine,
        () => { if (live === session) ended() },
        error => { if (live === session) failed(error) })
      session = live
    }
    const seconds = await session.play(track.card.id, at)
    if (id !== change) return
    track.seconds = seconds
    update('playing')
  } catch (error) {
    if (id === change) failed(error)
  }
}
async function select(index) {
  if (current !== index) return start(index)
  if (state === 'idle') return start(index, cursor)
  if (state === 'starting') {
    release()
    return update('idle')
  }
  const id = ++change
  try {
    if (state === 'playing') {
      update('paused')
      await session.pause()
      if (id === change) {
        cursor = session.time()
        progress(cursor)
      }
    } else {
      await session.resume()
      if (id === change) update('playing')
    }
  } catch (error) {
    if (id === change) failed(error)
  }
}
tracks.forEach(({ button }, index) => {
  button.onclick = () => {
    opener = button
    continuous = false
    select(index)
  }
})
get('all').onclick = () => {
  opener = get('all')
  if (continuous && current >= 0) select(current)
  else {
    continuous = true
    if (current === 0 && state === 'playing') update('playing')
    else start(0)
  }
}
get('toggle').onclick = () => select(current)
get('skip').onclick = () => start((current + 1) % tracks.length)
get('prev').onclick = () => start((current + tracks.length - 1) % tracks.length)
function closePlayer() {
  release()
  current = -1
  continuous = false
  panel.hidden = true
  update('idle')
}
get('stop').onclick = () => {
  closePlayer()
  opener?.focus({ preventScroll: true })
}
bar.oninput = () => {
  dragging = true
  progress(bar.valueAsNumber)
}
bar.onchange = () => {
  dragging = false
  cursor = Math.min(bar.valueAsNumber, tracks[current].seconds - .1)
  if (state === 'playing' || state === 'starting') start(current, cursor)
  else {
    // The suspended graph is still at the old cursor.
    release()
    update('idle')
    progress(cursor)
  }
}
bar.onpointercancel = () => { dragging = false; progress(cursor) }
window.addEventListener('pagehide', closePlayer)
