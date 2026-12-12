import { readFileSync, writeFileSync } from 'node:fs'
import { songs } from './songs.mjs'

// Reuse each studio's artwork and timeline in the player.
export function buildHome() {
  // The 303 adapter includes the speech buffer support used by that score
  // and can play every arrangement on one unlocked AudioContext.
  const { engine } = JSON.parse(readFileSync('songs/bleed-the-303/runtime.json', 'utf8'))
  let total = 0
  const tracks = Object.keys(songs).map((slug, index) => {
    const source = readFileSync('songs/' + slug + '/studio.html', 'utf8')
    const get = pattern => {
      const match = pattern.exec(source)
      if (!match) throw Error('Missing metadata in ' + slug + ' for ' + pattern)
      return match[1]
    }
    const title = get(/<title>(.*?) · /)
    const artist = get(/<div class="meta">([^<]+)</)
    const bpm = get(/id="tempo">([0-9]+ BPM)</)
    const duration = get(/id="total">([0-9]+:[0-9]{2})</)
    const wave = get(/id="wave" d="([^"]+)"/)
    const [minutes, seconds] = duration.split(':').map(Number)
    total += minutes * 60 + seconds
    return `<article id="${slug}" data-wave="${wave}">
        <a class="studio" href="./${slug}/" aria-label="Open ${title} by ${artist} in the studio">
          <div class="art">
            <div class="meta"><span>${String(index + 1).padStart(2, '0')}</span><span>${bpm}</span></div>
            <img src="./${slug}/art.svg" width="350" height="300" alt="">
            <time>${duration}</time>
          </div>
          <div class="title"><h2>${title}</h2><svg aria-hidden="true"><use href="#arrow"/></svg></div>
          <p>${artist}</p>
        </a>
        <button class="listen" aria-label="Play ${title}"><svg aria-hidden="true"><use href="#play"/></svg></button>
      </article>`
  })
  const duration = Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
  const template = readFileSync('site/index.html', 'utf8')
  writeFileSync('dist/index.html', template
    .replace('@@ENGINE@@', () => './assets/' + engine)
    .replace('<!-- SESSIONS -->', () => tracks.join('\n      '))
    .replace('<!-- SUMMARY -->', tracks.length + ' tracks　·　' + duration))
}
