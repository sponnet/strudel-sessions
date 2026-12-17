# Strudel × SuperSonic · Live sessions

[Een eigen nummer toevoegen met yt-dlp en Codex (Nederlands)](NUMMER-TOEVOEGEN.md)

Play the arrangements live in the browser, or open a cover to edit the score and synths while the music plays. Each studio has a scrolling track view and controls for saving your edits.

| Track | Original artist | Studio |
| --- | --- | --- |
| Blue Beings | Tamuz Dekel | `/blue-beings/` |
| Les Grandes Marches | Moderat | `/les-grandes-marches/` |
| The Arrival | FaderX | `/the-arrival/` |
| Bleed the 303 | Akona & Nick Slater | `/bleed-the-303/` |
| Feeling Good | Hypaton & David Guetta | `/feeling-good/` |
| Sanyacid | Cosmosis | `/sanyacid/` |
| Music Sounds Better With You | Stardust | `/music-sounds-better-with-you/` |

For the Moderat bass, jump to **Drop** and adjust **Bass reverb**. The reverb carries across notes and briefly ducks under the kick.

In Feeling Good, the lead is a wordless synthesized baritone. Edit **fgvoice** to change its vowels, breath and vibrato. Jump to **Build 2** to hear the pulse continue through the impact halfway to the second drop.

In Sanyacid, jump to **Spiral** and turn the **Lead** cutoff while the hook plays. Two staggered echoes fill the gaps between notes. **Voices** pairs a rising whistle with a wordless synth interpretation of the spoken interlude.

In Music Sounds Better With You, jump to **Disco** and turn the Guitar cutoff to hear the muted and open strokes. Listen for the **Dust** track behind the kicks at 1:48. **Underwater** strips the groove back to filtered bass, strings and a soft kick.

## Run locally

Use Node.js 22 or newer. The build uses only Node's built-in modules.

```sh
npm run dev
```

Open [localhost on port 4173](http://127.0.0.1:4173/). Set `PORT` to choose another port. Run `npm run build` after edits and refresh the browser. The server reads the generated `dist/` directory.

`npm test` rebuilds the site, compiles every synth, checks scheduled events and verifies that the homepage workers and studios use the same synth sources and note timings. It also checks the track knobs and Session mode clips. Only build trusted song files. The build evaluates the scores as JavaScript.

## Play it with a MIDI controller

Each track has knobs for its synths, such as cutoff, resonance, decay and accent for the 303. Drag a knob up or down, hold Shift for fine steps and double-click to reset. The middle position plays the sound in the score.

1. Choose **MIDI learn** and allow MIDI access. Use Chrome, Edge or Firefox on localhost or HTTPS.
2. Click a track knob or a **Live mix** fader.
3. Turn a knob on the controller. It now drives that control.

Repeat steps 2 and 3 for more controls, then press Escape. One hardware knob can drive several controls: assign it to each of them. To remove one assignment, select the control in MIDI learn and press Delete. The browser saves assignments per song. The controller must send absolute control change (CC) messages.

## Sync other synths

The studio can send MIDI clock, so synths and drum machines play along at the same tempo. Choose **Clock out**, then choose one or more MIDI outputs. The browser remembers them for every song.

Set the synth to follow external MIDI clock. When you press Play, its pattern starts on the next bar. It stops when you pause and starts again on the first bar after you resume. Jumping to another place in the song also restarts the pattern on a bar. Launching clips in Session mode does not interrupt it. If the synth sounds early or late, change **Delay**. A negative number sends the clock earlier.

### Example: a Behringer TD-3 as the 303

In this example the TD-3 plays the bass line of Bleed the 303 and the studio plays everything else.

1. Connect the TD-3 over USB. Hold **BACK** and **WRITE/NEXT**, then press selector **3** for USB clock and **7** for 24 pulses per quarter note. Use selector **2** instead of 3 if you connect the MIDI IN socket to an audio interface.
2. Program this pattern of 16 steps on the TD-3. It has the notes of bar 21, with the strongest accents and the longest notes as slides. **Up** means one octave higher.

   | Step | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
   | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
   | Note | G | G | G | G | G | G | G | G | G | G# | G# | G | G | G | G | G# |
   | Octave |   |   | up |   |   |   |   |   |   | up |   |   |   |   | up |   |
   | Accent |   |   |   | ● |   | ● |   |   |   |   | ● |   | ● |   | ● |   |
   | Slide |   |   |   | ● |   | ● |   |   |   | ● | ● |   |   | ● |   |   |

3. Open `/bleed-the-303/`, choose **Clock out** and select the TD-3.
4. Choose **Session** and click the clips of bar 21 in the **Bass**, **Kick** and **Drums** tracks. Leave the **303** track empty. The TD-3 starts on the first bar. If it does not, press its **START/STOP** button once and play the clips again.

To return the TD-3 to its own tempo, repeat step 1 with selector **1**.

## Launch clips in Session mode

Choose **Session** to play the song as looping clips. Each column is a track and each row is a bar. Click a clip to loop it until you start another clip in that track. Section names are beside the bar numbers. Click a name to scroll to the start of that section. The thin strip above the track names shows when changes happen: a waiting clip starts, or a track stops, when the strip is full. A playing clip is solid, with a moving line that shows how far it is. A waiting clip flashes. Click a bar number to launch the whole row, or an empty slot to stop that track. **Bars per clip** makes longer loops. The strip then covers the same number of bars, so clips of 4 bars start every 4 bars and stay together. If nothing is playing, a clip starts on the next bar. Choose **Session** again to continue the song from the last clip.

Double-click a clip to launch it as a one-shot. It starts when the strip is full, plays once and then its track is silent. The other tracks keep playing. A one-shot shows **1×** on the page. On an APC, tap the pad twice within 0.4 seconds.

Choose **Bars per clip** and click **Export MIDI** to download a ZIP containing one MIDI file per unique pattern in each track. Filenames include the first bar where the pattern appears. Alt-click (Option-click on Mac) a clip to save just that file. Files preserve tempo, loop length, note timing and velocity. Drum hits use General MIDI channel 10. Unpitched effects use middle C. Synth patches and automation stay in the studio.

With an Akai APC mini mk2 or APC Key 25 mk2 connected, the pads follow the page:

| Control | Action |
| --- | --- |
| Pad | Launch a clip. Tap twice for a one-shot. Dim is available, solid is playing, flashing is next |
| Scene button, right of the pads | Launch the whole row |
| Track button, below the pads | Stop that track |
| Shift + ▲ ▼ | Move one page |
| Shift + ◀ ▶ | Move one row |
| Shift + the lowest scene button, or **Stop all clips** on the Key 25 | Stop every clip |

Keep the APC mini mk2 in its session view. Its drum and note modes do not launch clips. The first APC mini and Key 25 work too, with their fixed colors.

## Deploy on Vercel

Use the directory containing `vercel.json` as the Vercel project root. The [project configuration](https://vercel.com/docs/project-configuration/vercel-json) selects the Other preset, runs `npm run build` and serves `dist/`. The site uses one directory per song. No environment variables or backend services are required.

With the Vercel CLI, run `vercel --target=preview` here for a preview and `vercel --prod` to publish when ready. Run `npm run check:site -- https://your-site.vercel.app` to verify a public deployment, including the audio engine and all score workers.

## Edit the music

- `site/` contains the homepage template, player and styles. `scripts/songs.mjs` defines the order, routes and export names.
- In `songs/<slug>/`, edit `score.strudel` for the arrangement and `synths.js` for the instruments. The build regenerates the live studio and scrolling track view.
- On the homepage, Play starts one Web Audio context. A worker evaluates the selected Strudel score and compiles the instruments. The player replaces the instruments and mixer when switching songs. Only the active session needs an audio engine.
- The seek bar uses the overview graphic in `studio.html`. The playhead follows the live synthesis clock. Bleed the 303 uses three short synthesized speech samples as instrument inputs.
- `vendor/` holds the browser runtime and compiler bundles. The homepage and studios load [SuperSonic](https://github.com/samaaron/supersonic) locally and use Web Audio. Start playback with a click. If the browser blocks AudioWorklet, SuperSonic generates short audio buffers live with the same WebAssembly processor.
- `songs/<slug>/knobs.js` lists the synths and knobs for each track. `studio/` holds the code that all studios share for knobs, MIDI and Session mode. Each knob scales the values in the score through a control bus, so changes also reach notes that are already queued or playing.

Feeling Good is maintained directly in `songs/feeling-good/` and skipped by the importer. To replace a song from a studio export, put the matching `.html` and `.strudel` files in one directory. The importer keeps the web player controls and styles. Save other edits before importing.

```sh
npm run import -- les-grandes-marches --from /path/to/outputs
npm test
```
