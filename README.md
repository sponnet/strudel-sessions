# Strudel × SuperSonic · Live sessions

Play the arrangements live in the browser, or open a cover to edit the score and synths while the music plays. Each studio has a scrolling track view and controls for saving your edits.

| Track | Original artist | Studio |
| --- | --- | --- |
| Blue Beings | Tamuz Dekel | `/blue-beings/` |
| Les Grandes Marches | Moderat | `/les-grandes-marches/` |
| The Arrival | FaderX | `/the-arrival/` |
| Bleed the 303 | Akona & Nick Slater | `/bleed-the-303/` |
| Feeling Good | Hypaton & David Guetta | `/feeling-good/` |
| Sanyacid | Cosmosis | `/sanyacid/` |

For the Moderat bass, jump to **Drop** and adjust **Bass reverb**. The reverb carries across notes and briefly ducks under the kick.

In Feeling Good, the lead is a wordless synthesized baritone. Edit **fgvoice** to change its vowels, breath and vibrato. Jump to **Build 2** to hear the pulse continue through the impact halfway to the second drop.

In Sanyacid, jump to **Spiral** and turn the **Lead** cutoff while the hook plays. Two staggered echoes fill the gaps between notes. **Voices** pairs a rising whistle with a wordless synth interpretation of the spoken interlude.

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

## Combine synths in the Synth explorer

Open `/explorer/` to build your own session with the synths of all songs. Click a synth to hear it, then drag it to one of the eight tracks. It brings up to four clips from its song along. A synth keeps the echoes and reverb of its song, and a kick also ducks the synths of other songs. Drop another synth on a track to play the same notes with a new sound.

In the **Edit** view, click a track or a clip to edit its notes:

- Click to add a note and drag to make it longer. Drag a note to move it, or its right edge to change the length. Some drums have a fixed length.
- Double-click a note to remove it, or select it and press Delete. The arrow keys move the selected note.
- Draw in the lane below the notes to change their level. Choose another **Lane** for settings such as cutoff, accent or bend.
- **Bars** sets the length of the clip. A longer clip repeats its notes.
- Click an empty slot to start a new clip. The ▶ button plays a clip while you edit it.

Choose **Session** to launch the clips. Click a clip to loop it, double-click to play it once, or click a row number to launch the row. **Clips start every** sets how many bars a waiting clip waits for. **Connect MIDI** adds the pads of an Akai APC, with the same buttons as in the studios below.

The browser saves your session. **Undo** also works with Ctrl+Z or ⌘Z.

## Launch clips in Session mode

Choose **Session** to play the song as looping clips. Each column is a track and each row is a bar. Click a clip to loop it until you start another clip in that track. Section names are beside the bar numbers. Click a name to scroll to the start of that section. The thin strip above the track names shows when changes happen: a waiting clip starts, or a track stops, when the strip is full. A playing clip is solid, with a moving line that shows how far it is. A waiting clip flashes. Click a bar number to launch the whole row, or an empty slot to stop that track. **Bars per clip** makes longer loops. The strip then covers the same number of bars, so clips of 4 bars start every 4 bars and stay together. If nothing is playing, a clip starts on the next bar. Choose **Session** again to continue the song from the last clip.

Double-click a clip to launch it as a one-shot. It starts when the strip is full, plays once and then its track is silent. The other tracks keep playing. A one-shot shows **1×** on the page. On an APC, tap the pad twice within 0.4 seconds.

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
- `explorer/` holds the Synth explorer. `scripts/explore.mjs` compiles the synths of a song for it and cuts clips from the score. Every song gets its own buses there, so their mixers can run side by side.
- `songs/<slug>/knobs.js` lists the synths and knobs for each track. `studio/` holds the code that all studios share for knobs, MIDI and Session mode. Each knob scales the values in the score through a control bus, so changes also reach notes that are already queued or playing.

Feeling Good is maintained directly in `songs/feeling-good/` and skipped by the importer. To replace a song from a studio export, put the matching `.html` and `.strudel` files in one directory. The importer keeps the web player controls and styles. Save other edits before importing.

```sh
npm run import -- les-grandes-marches --from /path/to/outputs
npm test
```
