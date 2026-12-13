---
name: woordkoor
description: Maak artistieke audiocompilaties van één woord, een stopwoord-mix of een klank (lachjes, 'hm', adem) uit het stemmy-archief — zoals JA. en NEE. Gebruik bij vragen om een compilatie/koor/supercut van een bepaald woord, tussenwerpsel, frase of gelach, ook als alleen het woord genoemd wordt ("maak er een van 'eigenlijk'").
---

# Woordkoor — één woord/klank → muziekstuk

Voorbeelden: `supercut/pieces/jaja.py` (JA., 987× 'ja' als koor), `supercut/pieces/nee.py` (NEE., fase/telling/polyritme),
`supercut/pieces/lach.py` (LACH., hoofdstukken). Gereedschap: `supercut/wordpool.py`.

## Formaat (afspraak met Tom)
- **Rond de minuut**, óf **3–4 hoofdstukken van 25–30 s** die elk op zichzelf staan (eigen begin, climax, einde)
  en los te delen zijn. Exporteer met `wordpool.export_chapters()`: elk hoofdstuk apart gemasterd + het geheel.
- Audio only, -14 LUFS (`mix.master`). Lever via SendUserFile; noem duur en hoofdstuktijden.

## Werkwijze (± 15–25 min totaal)
1. **Data eerst** (2 min): `eps = episodes("POM%")` (of `"%"` voor alles). Tel het woord, per podcast/jaar, en hoeveel
   er schoon staan. Vind de *vondsten*: een frase met ingebouwde vraag-antwoord ('Nee? Nee.'), een vraag die een
   antwoord oproept, een trend door de jaren, een gat in de data. Die bepalen het concept, niet andersom.
2. **Oogsten** (1 min): `harvest(eps, words={...}, phrases=[...])`; voor klanken zonder transcript: `gaps(eps)`.
3. **Knippen + meten** (~6 clips/s): `cut(cands)` → `snr`, `f0`, `centroid`, `rate` (pulsen/s), `dur`.
   Neem 1.000–3.500 kandidaten; filter op `snr > 4` (en `f0 > 0` als je wilt transponeren).
4. **Verifiëren** (1–3 min): `verify(good, expect_words([...]))` / `expect_text()` / `expect_laugh()`.
   Verwacht dat **20–35%** overblijft (woorden) of ~7% (lachjes uit gaten) — de prijs van schoon. 60+ verified clips
   is genoeg voor een koor. Clips die solo klinken daarna nog **los** checken (zie lachjes-sectie).
5. **Componeren**: schrijf een `supercut/pieces/<naam>.py` naar het voorbeeld van nee.py (Event-tijdlijn op een grid,
   `at(maat, tel)`), render met `mix.render`, stembus/muziekbus apart als er zinnen in zitten (`duck`).
6. **Controleren zonder te luisteren**: `check(pad, secties, stt_windows)` — niveau per sectie, spectrogram bekijken
   (Read de png), STT op losse sleutelmomenten (opening, coda, een vraag). Daarna bijschaven, opnieuw renderen (~45 s).

## Lessen (de dure)
- **Bronnen**: POM-AssemblyAI-items hebben de woorden in `items.transcript_data`, niet in fragments → de
  `supercut.corpus`-index mist ze. `wordpool.episodes()` pakt beide.
- **Transcriber bepaalt tussenwerpsels**: Nemotron (verbatim) heeft 3× zoveel 'ja' en heeft 'hm'; AssemblyAI
  schrapt 'eh/hm' grotendeels; EvB heeft geïnterpoleerde timing en Man man man deels foute timing → daar werken
  gaten/lachjes niet en is SNR onbetrouwbaar.
- **Timing-gaten zijn géén kwaliteitsmaat**: maar ~3% van de woorden staat >150 ms vrij. Meet SNR in de audio
  (kern vs ±150 ms) en verifieer met STT — die vangt buurwoorden en overspraak die SNR mist.
- **Niet per clip `audio.decode()`** (range-request per clip, kwartier voor 1.300 clips). Wel `cut()` (parallel)
  of `audio._full(url)` als het om een paar afleveringen gaat.
- **Zinnen**: knip tot woord-einde + 0,06 s; de standaard +0,18 s pakte soms het eerste woord van de ander mee.
  Check gekozen zinnen/coda's apart met STT: de langste 'Nee hoor.' bleek een lach.
- **Transponeren**: `nearest(pool, noot, k)` kiest clips die al dicht bij de noot liggen → weinig vervorming.
  `hold()` rekt een klinker uit tot koorpad ('jaaaa'); houd die -30 dB, hp 220 / lp 2600, anders verdrinkt alles.
- **Mix**: koor + sub + kick slaan het laag dicht en de master trekt de spraak weg. Stembus apart + `duck` (-10 dB).
- **Lussen**: bereken herhalingen uit de duur (`int((t1 - t0) / periode)`), niet als vast getal.
- **STT over een hele dichte mix** haakt af of hallucineert 'Ja. Ja. Ja.' → alleen momenten checken.

## Vormen die werkten (kies 1 per hoofdstuk)
- **Koor**: woord op akkoordtonen (arpeggio op achtsten, akkoord-stabs als antwoord), progressie Dm–Bb–F–C.
- **Vraag → antwoord**: echte vragen uit het archief, het koor antwoordt.
- **Fase** (Reich): één frase links/rechts in een lus, rechts 1,2% sneller; tweede laag tegengesteld.
- **Telling door de tijd**: chronologisch, pan 2016 links → 2026 rechts, dichtheid = data; datagaten = stilte + klok.
- **Polyritme uit frases**: drietallen ('nee, nee, nee') om de 1,5 tel tegen tweetallen op elke tel.
- **Wolk**: honderd clips in één maat, toonhoogte stijgend, daarna harde stilte en een droge coda (één echte zin).
- **Callback** naar een vorig stuk (het JA-koor in NEE.).

## Snelle routes / alternatieven
- Laat bestaande caches staan (`supercut/cache/pool/`, `supercut/cache/<stuk>/`); her-renderen kost ~45 s.
- Pitch/stretch (rubberband via ffmpeg) is de traagste stap bij renderen: cache met `lru_cache` per (clip, noot).
- Wil je meer materiaal van een tussenwerpsel: transcribeer extra afleveringen met Nemotron
  (`stemmy transcripts transcribe-deepinfra`, circa 12 dollarcent per uur) — verbatim levert de tussenwerpsels die AssemblyAI schrapt.

## Klanken zonder transcript (lachjes, adem) — uit de LACH.-test
- Bron = `gaps(eps, 600, 3000)`. POM: 23.762 gaten in 143 afleveringen. Steekproef van 3.000 → `cut(..., pad=0, edges=False)`
  (~10 min) → stille gaten weg (`rms > -38 dB`: 2.180 over) → `verify(..., expect_laugh(0), events=True)` → **164 zuivere
  lachjes (~7%)**. Knip daarna bij met `trim_to_event()`. Kenmerken (`centroid`, `rate`, `dur`) sorteren ze tot instrument:
  dof → kick, schel → snare, kortst → hihat, stemhebbend (`f0`) → bas/koor, hoge `rate` → 'hahaha'-solo.
- **Audio-events in een batch-call zijn onbetrouwbaar**: ElevenLabs tagt in een lange plak veel minder events en mist
  soms een woord ('Nee' in een "lachje"). Labels als [zucht] bleken los gehoord [gelach]. → Elke clip die solo of als
  slot klinkt (patiënt nul, coda, slotlach) **apart** door `_stt()` halen; batch is goed genoeg voor de massa.
- Vondsten kunnen uit de verificatie zelf komen: een "lachje" dat los '[ademt in]' bleek, werd het slot (op adem komen).
- Frases in `harvest()` moeten genormaliseerd zijn zoals `norm()`: "z'n" blijft "z'n" (niet "zn").

## Vormen uit LACH. (aanvulling)
- **Besmetting**: 1 → 2 → 4 → … → 64 clips in golven van 3 s, panbreedte groeit per golf; harde stop; droge zin.
- **Machine**: een groove waarin elk instrument uit het materiaal zelf komt (zie hierboven).
- **Shepard**: elke 0,55 s een halve toon hoger, 5 octaaflagen met klokvormige gain rond MIDI 62 → stijgt eindeloos.
- **Deadpan-contrast**: het woord zónder de klank ('Grappig.' zonder lach) tot koor, dan één echte lach.

## Hele zinnen (ZINNEN., dec 2026)
- `supercut/zinnen_oogst.py` oogst hele zinnen per soort (toch?-vragen, 'Ik wil…', 'Waarom…?', 'Ik weet het niet.',
  aarzelingen) → `supercut/cache/zinnen/pool.pkl`; `supercut/pieces/zinnen.py` = 4 hoofdstukken. `python -m supercut.zinnen_oogst eh weetniet` oogst alleen die soorten opnieuw.
- Zin = tot en met . ? !, één spreker, ≥150 ms stilte ervoor/erna (kort: 80 ms). Aarzeling = pauze ≥650 ms midden in een zin
  (de transcriber schrapt de 'eh', de stilte blijft); daar is SNR zinloos (drempel −2) en is er na het woord geen stilte.
- **Nep-woordlijsten in fragments**: sommige fragments bevatten trefwoordlijsten ('Ollama, Ollama, HuggingFace') met verzonnen
  tijden → valse 'vondsten'. Altijd eerst STT-verifiëren vóór je een telling als bevinding brengt.
- **ElevenLabs-tegoed op** → `_stt` valt terug op DeepInfra/Nemotron (`STT=deepinfra` forceert). Nemotron-woordtijden zijn
  losser en soms dubbel: `verify` wijst nu elk woord toe aan de clip waar zijn midden valt en ontdubbelt; gap ≥1,6 s.
