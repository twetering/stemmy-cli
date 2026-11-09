---
name: langs-de-lijn
description: Maak een NOS Radio 1 'Langs de Lijn'-parodie (±60–90 s) van een wedstrijdverslag of onderwerp, met gekloonde stemmen van de echte presentatoren/verslaggevers, de doorlopende tune en kolkend stadiongeluid. Gebruik bij een wedstrijdverslag van SVMM (het jeugdteam van Toms zoons), bij 'langs de lijn', voetbalcommentaar-parodie, of als Tom een verslag plakt.
---

# Langs de Lijn — wedstrijd → radiofragment

Code: `langsdelijn/` (`maak.py` = alles per fragment). Materiaal staat klaar (zie onderaan); per nieuw
fragment zijn alleen stap 1–4 nodig. Render ±25–60 s, jury ±20 s.

## 1. Gegevens verzamelen (interview als het niet compleet is)
Kopieer `langsdelijn/wedstrijd_formulier.md` → `langsdelijn/verslagen/<datum>_<tegenstander>.md` en vul in.
Ontbreekt er iets, vraag Tom in één bericht (alleen wat ontbreekt):
- tegenstander, thuis/uit (plaats), datum + aftrap (altijd 's ochtends), uitslag als die bekend is
- weer, en één 'bijzonder' moment (discutabele beslissing, clubtraditie, iets over Maarn/Maarsbergen)
- wie scoorde / wie opviel, wie er niet bij was
- nieuwsfeitje voor de nieuwslezer vooraf (leeg = geen nieuws), reclame ja/nee/idee
Het verslag zelf (vrije tekst van een ouder) gaat onder `## Verslag`. Kindernamen: `langsdelijn/verslagen/`
staat in .gitignore — nooit committen.

## 2. Maken
```bash
venv/bin/python -m langsdelijn.maak --wedstrijd langsdelijn/verslagen/<bestand>.md --naam <naam>_v1
venv/bin/python -m langsdelijn.maak --script output/langsdelijn/<naam>_v1.json --naam <naam>_v2   # hermixen/tekst aangepast
venv/bin/python -m langsdelijn.maak "Tom scoort zijn eerste goal ooit"                            # vrij onderwerp
```

## 3. Controleren (verplicht vóór opleveren)
- Lees het script (`output/langsdelijn/<naam>.json`): elk kind genoemd en alleen positief; geen verzonnen rollen
  (wie keepte staat er niet? dan 'onze keeper'); nergens 'middag'/'avond'; geen teamcode (JO8-2); ≤90 s.
- `venv/bin/python -m langsdelijn.jury output/langsdelijn/<naam>.mp3` → doel: woordrecall ≥90%, −16 LUFS,
  true peak ≤ −1,5 dBTP. Het luisteraar-cijfer (gpt-audio) blijft op ~8 hangen en geeft generieke tips:
  alleen grove sanity check, niet op tunen.
- Renderpagina voor Toms oordeel: preview `keuring` → http://localhost:7846/renders (cijfer + opmerking per render,
  opgeslagen in `output/langsdelijn/beoordelingen.json` — lees die vóór een nieuwe ronde).

## 4. Opleveren
SendUserFile met de mp3; noem duur, wie erin zitten, de commercial/het nieuws, en wat de jury mat.

## Wat het goed maakt (v6 — "kolkt zoals het hoort")
- **Korte beurten, snelle wissels**: echte uitzending = 3–4 s per beurt. 16–20 segmenten (13–15 als er nieuws
  en reclame bij zitten), presentatoren vaak 3–10 woorden.
- **±70% 'rustig'**, hooguit 2× kans/spanning/goal. Rustige, droge presentatoren tegenover enthousiaste
  verslaggevers. De Champions League-sfeer komt uit de MIX, niet uit de tekst: in v7 schreef de prompt
  'het publiek kolkt'/'zinderend' en kreeg het meer hoge sfeer-segmenten → rare stemmen. Teruggedraaid.
- **De tune loopt door** (hele YouTube-versie, `bron/tune.wav`): gestart zodat de slotklap 0,35 s na het laatste
  woord valt; −11 dB onder spraak, zwelt aan in pauzes, wijkt bij een goal. Opening = echte uitzendtune (4,9 s,
  `jingle_382`), presentator zet in op de laatste klank. Vocale stationsjingle als scharnier naar het slot.
- **Eindtune + stelling** ('De stelling luidt…' / 'Nieuwe stelling doen?') werkt als afsluiter.
- **Goal-sequentie**: echt gejuich (Demucs, commentator eruit) + gegenereerde piek; 2 s niet ducken; 3 s later
  een spreekkoor. Stadion-fundament = alle bedden gestapeld (breed, eigen startpunt) zodat het nooit stilvalt.
- **Echte kruiderij** (`geluiden/echt/`): 'Mooie goal.' (Maduro), 'Ja hè?' (Henry), 'Nee, daar hebben we geen
  tijd voor.' (Borst) — max 2 per fragment, het LLM kiest.

## Valkuilen (elk kostte een ronde)
- **Eenpass-loudnorm = AGC**: strijkt alle dynamiek glad (−20 dB overal, LRA 1,8). Nu: vaste gain + alimiter.
- **Whisper gooit een venster dat met muziek begint weg als 'MUZIEK'** → valse verstaanbaarheidsgaten. Jury
  gebruikt daarom `_tijden` (door de mixer in het script gezet) en vensters van 14 s op spraakbegin.
- **Voxtral ontspoort soms** (14 woorden → 45 s gebrabbel, of afgekapt). `spreek()` bewaakt het tempo en
  genereert opnieuw. Komt bij ±1 op 6 segmenten voor; geen probleem meer.
- **Het script-LLM negeert de woordlimiet** → automatische inkortronde (tool_result 'te lang') tot ≤1,2× doel.
- **Afkortingen**: 'SVMM JO8-2' werd 'S.E.V.M.M. God A.O.'. `UITSPRAAK` (es-vee-em-em, es-vee) + prompt: teamcode
  nooit noemen. Nieuwe afkorting? Voeg een regel toe aan `UITSPRAAK` in maak.py.
- **Achtergrond te hard** maakt het 'rommelig': stem −17, publiek onder spraak −6 dB geduckt; muziek −11 dB.
- **ElevenLabs Voice Isolator** weigert < 4,6 s → `bouw.isoleer()` vult aan met stilte.
- Starter-abo = 10 clone-slots: NIET nodig, Voxtral kloont per aanroep uit een sample (`stemmen/*.mp3`).
- Sonnet 5.5: geen geforceerde `tool_choice`; `segmenten` komt soms als JSON-string terug (wordt opgevangen).

## Materiaal (eenmalig per uitzending, gecached)
Bron: NOS Langs de Lijn 8-11-2026 (5 uur, `bron/`). Pijplijn, alleen opnieuw bij een nieuwe uitzending:
`transcribeer` (AssemblyAI + sprekers) → `oogst` (Claude koppelt namen) → `advies` (pyannote) → `luister`
(gpt-audio: reclame/nieuws 31/31, tune 11/12; opwinding/publiek onbetrouwbaar) → keuring door Tom (preview
`keuring`) → `bouw` (isolator, Demucs, jingles automatisch geknipt op woordtijden + tune-sjabloon) → `refs`
(kalm = Toms keuze; opbouw/goal automatisch) → `omroep` (nieuwslezer, reclamestem, STER) → `kruiderij` → `stijl`.
Stemmen: Henry Schut, Hugo Borst (studio), Richard van der Maden, Mark Kloostra, Jan Vincent van Zuiden
(verslaggevers), Jennifer Okkeloen (nieuws), een reclamestem. Kloongelijkenis 0,5–0,64 (herkenbaar, niet perfect).
