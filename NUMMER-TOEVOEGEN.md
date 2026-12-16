# Voeg je eigen nummer toe aan Strudel Sessions

Je maakt een live gespeelde versie met Strudel en SuperSonic. De mp3 dient alleen als luisterreferentie. De browser maakt alle klanken zelf.

## 1. Fork en start

Open [github.com/sponnet/strudel-sessions](https://github.com/sponnet/strudel-sessions) en klik op **Fork → Create fork**. Gebruik op macOS met Homebrew onderstaande commando’s. Vervang `JOUW-NAAM` door je GitHub-gebruikersnaam en gebruik overal dezelfde korte naam voor je song, bijvoorbeeld `mijn-nummer`.

```sh
brew install git node yt-dlp ffmpeg
git clone https://github.com/JOUW-NAAM/strudel-sessions.git
cd strudel-sessions
git remote add sponnet https://github.com/sponnet/strudel-sessions.git
git fetch sponnet midi-clock
git switch --no-track -c song/mijn-nummer FETCH_HEAD
npm run dev
```

Open [localhost:4173](http://127.0.0.1:4173/) en probeer **Music Sounds Better With You**. Laat de server draaien. Gebruik voor de volgende stappen een tweede terminal in de projectmap. Node.js 22 of hoger volstaat voor de site.

## 2. Maak een luisterreferentie

Gebruik een eigen opname of een video die je mag downloaden. Heb je al een mp3, sla deze stap over. Vervang `YOUTUBE-URL` door de volledige link.

```sh
yt-dlp --js-runtimes node --no-playlist --no-overwrites \
  -x --audio-format mp3 --audio-quality 0 \
  -o "$HOME/Downloads/mijn-nummer.%(ext)s" 'YOUTUBE-URL'
```

## 3. Open de projectmap in Codex en voeg de mp3 toe

Geef deze prompts één voor één. Vul eerst titel en artiest in.

**Luisteren**

> Luister naar de bijgevoegde mp3 van [titel] door [artiest]. Meet BPM, toonsoort en de inzet van de eerste tel. Maak een tabel met tijdcodes en maten per sectie. Beschrijf de groove, baslijn, akkoorden en herkenbare melodie. Geef aan waar je twijfelt.

**Bouwen**

> Maak op basis van die analyse een volledig gesynthetiseerde versie in songs/mijn-nummer/. Gebruik songs/music-sounds-better-with-you/ als technisch voorbeeld. Schrijf een eigen score.strudel en synths.js. Speel de zangmelodie met een woordloze synth. Houd de mp3 buiten de repo. Zorg dat bridge.mjs en de browserbundel bridge.js dezelfde timing en instrumenten gebruiken. Werk de mixer, tracknamen, knobs.js, sectieknoppen, tijdlijn en SVG-cover bij. Registreer 'mijn-nummer': null in scripts/songs.mjs en voeg de song toe aan site/styles.css en README.md. Behoud de andere nummers. Draai npm test.

**Beluisteren en bijsturen**

> Vergelijk de eerste groove, het refrein en de break met de mp3. Op [tijdcode] hoor ik [verschil]. Pas dat gericht aan. Test de homepage, Play, springen tussen secties, Session en Export MIDI. Draai npm test opnieuw en geef de lokale link.

Na elke build kun je [de nieuwe studio](http://127.0.0.1:4173/mijn-nummer/) verversen. Gebruik `npm run build` als je zelf bestanden aanpast.

## 4. Deel je nummer

```sh
npm test
git add songs/mijn-nummer scripts/songs.mjs site/styles.css README.md
git diff --cached --stat
git commit -m "Add mijn-nummer session"
git push -u origin song/mijn-nummer
```

Controleer vóór de commit dat je alleen je nummer en de bijbehorende wijzigingen deelt. Open op GitHub een pull request van **JOUW-NAAM/strudel-sessions → song/mijn-nummer** naar **sponnet/strudel-sessions → midi-clock**. Vermeld de artiest, titel en een interessant luistermoment.
