---
name: aflevering-videoclip
description: Maak van één video-podcastaflevering (YouTube) een muzikale videoclip van 60–90 s met alleen echte stemmen en echt beeld (episode → videoclip). Gebruik bij vragen om een clip, meme-compilatie of 'carnavalskraker' van een specifieke aflevering, of om het model van "Sparen kost geld" (POM S12E05) te herhalen.
---

# Aflevering → videoclip

Het werkende model (POM S12E05 "Let op: geld sparen kost geld" → carnavalskraker, door de gebruiker
"he-le-maal wat ik zocht" genoemd). Referentie: `supercut/clip/geld.py` (audio) + `supercut/clip/videoclip.py`
(beeld); museum: `output/clip/museum/2026-10-18_s12e05_sparen_kost_geld.mp4`.

## Het concept in één zin
Een **echt liedje** (gezongen refrein, korte vorm) waarin de **coupletten verteld worden door echte zinnen uit
de aflevering**, en een **video die bij elke zin het échte frame van dat moment toont** — droog, ongemakkelijk,
geen enkele toevoeging.

## Gouden regels (geleerd, niet onderhandelbaar)
1. **Audio eerst, beeld pas als de audio af is.** De muziek bepaalt het ritme van de beelden, nooit andersom.
2. **60–90 seconden.** Langer = saaie spanningsboog. Vorm: intro 4 · couplet 8 · refrein 8 · couplet 8 · break 4 · slotrefrein 8 · outro 2 maten.
3. **Het moet een nummer zijn, geen compilatie met muziekje.** Daarom: een *gezongen* refrein (ElevenLabs Music met `lines`), en echte stemmen die het refrein inzetten en de zanger antwoorden.
4. **Alleen echte stemmen en echt beeld.** Geen lipsync (voelt nep), geen vocoder (onverstaanbaar), geen gegenereerde effecten/juichende menigte (niet authentiek), geen tekst/knipsels/logo's/Clippy in beeld (te druk; de droge ironie ís het effect).
5. **Wie spreekt, spreekt echt; wie niet spreekt, luistert echt.** Nooit een shot van iemand die in de bron praat terwijl een ander de zin heeft.
6. **Nooit over de zang heen.** Elke zin wordt getoetst aan de woordtijden van de zang (STT op de take).
7. **Bewaar elke versie** in `output/clip/museum/` (datum + naam) en commit per versie; later worden de beste onderdelen gecombineerd.
8. **Kies het onderwerp/de hook uit de aflevering zelf** — vaak zegt iemand de titel letterlijk ("Let op: geld sparen kost geld"). Muziekgenre past bij de ironie van het onderwerp (geld → carnavalskraker).

## Stappen

### 1. Voorbereiden (één commando, alles gecachet)
```bash
PYTHONPATH=src:. venv/bin/python -m supercut.clip.aflevering "<youtube-url>" --sprekers 3 \
  --profiel alexander=output/clip/pom4/stem_alex.npy --profiel ernst=output/clip/pom4/stem_ernst.npy
```
Map: `output/clip/afl/<video-id>/`. Doet: download 720p · audio 48k · **ElevenLabs STT** met diarisatie (≈ $0,40/uur; de
standaard — alles op één plek, en ElevenLabs kan ook tijden per letter leveren; `STT=assembly` alleen als noodoptie bij op tegoed) ·
sprekers koppelen via stemprofielen (onbekend = `gast`) · **paneelnaden pixelexact meten** (POM-drieluik is níet
in gelijke derden: 433/419/428 px) · paneel ↔ persoon via correlatie spreken/beweging · **luistervensters** (persoon zwijgt
≥ 4 s én drieluik in beeld, dus geen titelkaarten) · **knikken** per persoon (optical flow) · zinnen + Decisions-scores.

Controleer de uitvoer: `sprekers.json` (gelijkenis ≥ 0,8 voor bekende hosts), `panelen.json` (correlatie spreker→eigen
paneel duidelijk het hoogst), aandeel drieluik. Nieuwe host? Maak een stemprofiel (`harvest.voice` op 4 lange stukken).

### 2. Materiaal kiezen (Claude cureert, Decisions helpt)
Uit `zinnen.json` (gesorteerd op songregel/hook/grappig/ongemak/thema):
- **De hook**: de zin die het onderwerp samenvat (vaak de titel); die zet straks het refrein in.
- **Couplet 1**: het onderwerp in 4–6 zinnen, met een **echo** (twee mensen die hetzelfde zeggen: "10 miljoen verloren").
- **Couplet 2**: escalatie/absurditeit (Trump-dollars, heroïne-vergelijking, haai in het badje).
- **Break**: één grote, droge oneliner ("Als het eb wordt, zie je wie er naakt zwemt") + een echo ("This time is different" × 2).
- **Woordmelodie** (slotrefrein, instrumentale helft): 6–9 losse kernwoorden uit de aflevering op een 3-3-2-ritme
  (posities 0,3,6,8,11,14 in achtsten). Kies exemplaren met de meeste stilte eromheen.
- **Afsluiter**: een meta-zin of droge grap ("de meest verwarrende CTA in de geschiedenis van POM").
- Verdeel de sprekers eerlijk; geen gast die alles zegt.

### 3. Het lied (ElevenLabs Music; Replicate `minimax/music-1.5` / `lucataco/ace-step` als extra takes via `muziek.replicate_lied`)
**Kies het genre bij het gesprek** — nooit standaard carnaval. Lees de transcriptie (vooral de spannendste passage) en
vertaal de dynamiek naar een genre met ironie: geld → carnavalskraker; vijandig duel journalist vs. techbros →
spaghettiwestern. Leg de keuze en de reden vast. **Geen artiesten- of componistnamen in de stijlvelden** (ElevenLabs weigert het plan; beschrijf het geluid: "1960s Italian western film score").
`supercut.clip.muziek.plan()` + `genereer()`; 140 BPM werkt goed. Secties met exacte maatduur; coupletten
`["...", "room for spoken word samples", "no vocals"]` met `niet=["singing","vocals"]`; refreinen met `tekst=[4 regels]`.
Genereer **2–3 takes** (verschillende seeds) en kies op analyse, niet op hoop:
- tempo/fase meten (onset-envelop, fase-scan; ElevenLabs houdt het tempo, níet altijd de secties),
- STT op de take: zingt hij in de refreinmaten en zwijgt hij in de coupletten? (take met zang op de verkeerde plek = weg),
- bewaar `takeNN.stt.json`: die woordtijden zijn de 'verboden zones' voor zinnen.
Nederlandse zang komt er beschonken uit ("Lero, sparen kost geld") — bij carnaval is dat een feature.
Analyse: `PYTHONPATH=src:. venv/bin/python -m supercut.clip.takes <bpm> <takes…>` (tempo, fase, zangmaten, zang buiten refrein).
Getest (S12E06): Replicate MiniMax Music 1.5 en ACE-Step **negeren instrumentale secties** (zingen "aha aha" in de intro /
in de coupletten, 100–120 s lang) — ElevenLabs met compositieplan is voor deze vorm de enige die de structuur houdt.

### 4. Arrangement (audio) — kopieer `supercut/clip/knuppel.py` (nieuwste sjabloon; `geld.py` is het origineel)
`knuppel.py` heeft `exact()`: elke gekozen zin wordt opnieuw geknipt met ElevenLabs STT op een venster van ±1,5 s
(gecachet in `stt_vensters/`), uitgelijnd op de bedoelde tekst en alleen uitgebreid met woorden die er echt op lijken.
Zo zijn de knippen ook goed als de transcriptie van de hele aflevering grof is (AssemblyAI gaf woorden van 0 ms).
Pas aan: `TAKE`, `BPM`, `FASE`, `ZINNEN` (naam → (starttijd, eerste woorden ter controle)), `WOORDEN`, en de paden naar
`afl/<id>/stt.json`, `zinnen.json`, `audio48k.wav`. Regels in de code:
- knip op STT-woordgrenzen (−0,07 / +0,16 s) en dan `fx.zacht()` naar de stilste punten (geen klikjes, geen buurwoorden);
- `zeg(naam, at(maat, tel))` plaatst; botsingen met de zang worden gemeld → verschuiven tot 'over de zang heen: niets';
- de hook mag niet in de eerste zangwoorden lopen (eindig ≥ 0,05 s vóór de eerste zangnoot);
- 'de zaal': echte korte reacties (`output/clip/pom4/reacties/`: ja, precies, jezus, ongelooflijk…) in pauzes, niet erover;
- muziek duckt 45 % onder spraak; master −14 LUFS;
- schrijf `lied.json` (naam, bpm, fase, refreinmaten waarin gezongen wordt) en `events.json` (met `bron`-tijd per zin/woord).
Controle: ElevenLabs STT op de hele mix — elke zin en het refrein moeten letterlijk terugkomen.

### 5. Beeld
```bash
PYTHONPATH=src:. venv/bin/python -m supercut.clip.videoclip output/clip/afl/<id> output/clip/<clipmap> --stills   # eerst stills bekijken
PYTHONPATH=src:. venv/bin/python -m supercut.clip.videoclip output/clip/afl/<id> output/clip/<clipmap>
```
- Bij elke zin/woord: het **volledige echte frame op de brontijd** (authentiek, naadloos; korte woorden = flitsen van echte monden).
- Daartussen: drieluik uit drie luistervensters, pixelexact op de gemeten naden (frames altijd volledig lezen en in numpy
  snijden — ffmpeg-crop met oneven breedte geeft scheve frames).
- In de **gezongen refreinmaten**: per persoon een doorlopend luisterfragment met veel knikken, getimewarpt zodat elke echte
  knik op een tel valt (afstand tussen knikken afronden op hele tellen; snelheid blijft ≈ 1). Dit is het effect dat werkt:
  "ze luisteren naar de muziek".
- Bronpositie volgt de **klok van de clip** (`frame(t - a)`), niet het aantal getoonde frames — anders lopen sporen achter
  na verborgen stukken.
- Geen knippen korter dan 0,9 s behalve echte woorden/zinnen; knip in rustige stukken op maatgrenzen (om de 4 maten).

### 6. Meten vóór je het laat zien
- zwarte frames per paneel (moet 0 zijn; oorzaak meestal afronding op knipgrenzen → tolerantie 1e-4);
- knikken t.o.v. de tel (optical flow op het paneel in de render): doel mediaan < 25 ms; een constante afwijking = verkeerde
  ankers of verborgen-frame-drift;
- flitsshots < 0,9 s die geen zin/woord zijn: 0;
- duur van de render = duur van de audio (een afwijking betekent dat er frames met de verkeerde grootte naar de encoder gingen);
- contactsheet (`fps=1/5,tile=5x3`) zelf bekijken.
Regressietest van de pijplijn: `output/clip/geld_regressie/` opnieuw renderen tegen `output/clip/afl/6ZjpLmui7ww`
(knikken in de refreinen: mediaan 20–29 ms).
Rapporteer eerlijk wat niet gehaald is (bijv. hosts knikken minder overtuigend dan de gast).

## Beginnersfouten (S12E06 v1 → v2, door de gebruiker afgekeurd)
- **Elke zin precies één keer.** `zeg()` weigert een tweede gebruik (assert). Een echo mag alleen met twee verschillende mensen.
- **Wie nauwelijks spreekt, kan eruit.** Zet in `lied.json` `"personen": [...]`: de renderer snijdt dan op hun (aangrenzende)
  panelen, ook bij de echte frames. Een duel = twee mensen in beeld.
- **Geen pratende monden bij luisteren.** Diariseer met ElevenLabs (vangt korte 'ja's), en de renderer kiest per luistershot
  uit zes kandidaten de stilste mond (bewegingsmeting op het mondgebied). Controle: mondbeweging luisteren ≪ spreken
  (S12E06: 1,3 vs 4,7 en 0,7 vs 2,7).
- **Energie boven sfeer.** Kies het genre op energie die bij de dynamiek past (paranoia → drill), niet alleen op het plaatje
  (western was 'niet echt boeiend').
- **Stotters met een frase, niet met één woord** ("pakken ze mij" ×2): één woord uit vloeiende spraak wordt "klak klak".
- **Knikanalyse alleen met duidelijke beat** (`--knikken` bij voorbereiden, `"knikken": true` in `lied.json`); anders weglaten.

## Wat níet werkte (niet herhalen)
lipsync (LatentSync: "weird en niet-authentiek") · WORLD-vocoder-zang (onverstaanbaar, nepstem) · gegenereerde publieks-sfx ·
knipsels/tekst/Clippy/logo in beeld · 2+ minuten · trance-compilatie zonder gezongen refrein ("compilatie met muziekje") ·
zinnen uit andere afleveringen in het drieluik (dan praat niemand echt).

## Voorbeelden
| Aflevering | Genre (waarom) | Hook | Map |
|---|---|---|---|
| POM S12E05 sparen | carnavalskraker (geld + feest = ironie) | Ernst-Jan: "Let op: geld sparen kost geld" | `output/clip/geld/` |
| POM S12E06 Niknam v1 | spaghettiwestern-duel — afgekeurd: te weinig energie | Alexander: "Waarom pakken ze mij?" | `output/clip/knuppel/` |
| POM S12E06 Niknam v2 | drill (paranoia), alleen Alexander vs. Stijn | idem | `output/clip/knuppel2/` |

## Kosten per clip (indicatie)
STT hele aflevering ≈ $0,40/uur · Decisions ≈ $0,10 · 2–3 muziektakes · een paar korte STT-checks. Rekentijd: voorbereiden
≈ 15 min (knikken), render ≈ 3 min.
