---
name: langs-de-lijn
description: Maak een NOS Radio 1 'Langs de Lijn'-parodie (±150–200 s bij een wedstrijd) van een wedstrijdverslag of onderwerp, met gekloonde stemmen (Voxtral) van de echte presentatoren/verslaggevers, een STER-commercial met muziekbed, de doorlopende tune en kolkend stadiongeluid. Gebruik bij een wedstrijdverslag van SVMM (het jeugdteam van Toms zoons), bij 'langs de lijn', voetbalcommentaar-parodie, of als Tom een verslag plakt.
---

# Langs de Lijn — wedstrijd → radiofragment

Code: `langsdelijn/` (`maak.py` = alles per fragment). Materiaal staat klaar (zie onderaan); per nieuw
fragment zijn alleen stap 1–4 nodig. Render ±3–4 min voor 160 s (script + eindredactie + best-of-3 sleutelzinnen), jury ±20 s.

## 1. Gegevens verzamelen (interview als het niet compleet is)
Kopieer `langsdelijn/wedstrijd_formulier.md` → `langsdelijn/verslagen/<datum>_<tegenstander>.md` en vul in.
Ontbreekt er iets, vraag Tom in één bericht (alleen wat ontbreekt):
- tegenstander, thuis/uit (plaats), datum + aftrap (altijd 's ochtends), uitslag als die bekend is
- weer, en één 'bijzonder' moment (discutabele beslissing, clubtraditie, iets over Maarn/Maarsbergen)
- wie scoorde / wie opviel, wie er niet bij was
- reclame ja/nee/idee (een eigen sponsor met een ironische twist werkt goed: Kleurenwaaier op een zwart-wit shirt)
- nieuws vooraf: standaard UIT (Tom: 'vlak, geen tune, saaie tekst — de tune als opening zet meteen sfeer').
  Alleen invullen als Tom er expliciet om vraagt.
Het verslag zelf (vrije tekst van een ouder) gaat onder `## Verslag`. Kindernamen: `langsdelijn/verslagen/`
staat in .gitignore — nooit committen, ook niet in deze skill.

## 2. Maken
```bash
venv/bin/python -m langsdelijn.maak --wedstrijd langsdelijn/verslagen/<bestand>.md --naam <naam>_v1
venv/bin/python -m langsdelijn.maak --script output/langsdelijn/<naam>_v1.json --naam <naam>_v2   # tekst aangepast / hermixen
venv/bin/python -m langsdelijn.maak "Tom scoort zijn eerste goal ooit"                            # vrij onderwerp
```
Kleine tekstcorrectie (bv. een verzonnen stand)? Pas de tekst in het script-JSON aan en hermix met `--script`:
alleen dat segment wordt opnieuw gesproken.

## 3. Controleren (verplicht vóór opleveren)
- Lees het script: ALLE spelers uit het verslag minstens 1× bij naam (tel ze na, ook debutanten en wie er niet
  bij was) en alleen positief; geen verzonnen rollen (wie keepte staat er niet? dan
  'onze keeper'); geen verzonnen stand als de uitslag leeg is; nergens 'middag'/'avond'; geen teamcode (JO8-2);
  geen 'Nieuwe stelling doen?'; reclame niet vlak na een goal; slotreactie gaat óp de stelling in; Borsts 'geen
  tijd voor' nooit na lof voor kinderen; geen 'Dat was het nieuws' zonder nieuws; 150–200 s.
- `venv/bin/python -m langsdelijn.jury output/langsdelijn/<naam>.mp3` → doel: woordrecall ≥90%, −16 LUFS,
  true peak ≤ −1,5 dBTP. Het luisteraar-cijfer (gpt-audio) blijft op ~8 hangen en geeft generieke tips: alleen
  grove sanity check, niet op tunen. Is een segment 'slecht verstaan', knip het eerst los uit de mix (`_tijden`
  in het script) en transcribeer dat: meestal is het Whisper ('MUZIEK', 'Reclame?') en niet de mix.
- Geen renderpagina of scores: Tom wil gewoon de mp3 en geeft feedback in de chat.

## 4. Opleveren
SendUserFile met de mp3; noem duur, wie erin zitten, de commercial/het nieuws, en wat de jury mat.

## Wat het goed maakt (v6 — "kolkt zoals het hoort")
- **Lengte = aandacht**: met alle spelers bij naam is ±170 s standaard (`--wedstrijd`: 20–26 segmenten,
  ±420 woorden). Korter wordt afraffelen zonder narratief (Aurora v3, DVSU v1).
- **Ritme**: presentatoren kort (3–12 woorden), verslaggevers ADEM: blokken van 2–3 zinnen (10–20 s).
- **Eén verhaal, geen blokjes**: chronologisch, elke overdracht haakt in op wat net gebeurde, presentatoren
  bruggen, verslaggevers sluiten af met een haakje naar de studio. In de mix: bij elke locatiewissel 0,45–0,55 s
  adem waarin de tune aanzwelt, stadionbedden vloeien 0,6–1 s in elkaar over, ducking-release 0,45 s.
- **±70% 'rustig'**, hooguit 2× kans/spanning/goal. Rustige, droge presentatoren tegenover enthousiaste
  verslaggevers. De Champions League-sfeer komt uit de MIX, niet uit de tekst: in v7 schreef de prompt
  'het publiek kolkt'/'zinderend' en kreeg het meer hoge sfeer-segmenten → rare stemmen. Teruggedraaid.
- **Warme opening**: 'Goedemorgen, welkom bij Langs de Lijn…'. Opening, nieuws en goal zijn sleutelzinnen:
  best-of-3 takes, gekozen op gelijkenis met de echte stem + natuurlijk tempo (`beste_take`).
- **De tune loopt door** (hele YouTube-versie, `bron/tune.wav`): gestart zodat de slotklap 0,35 s na het laatste
  woord valt; −11 dB onder spraak, zwelt aan in pauzes, wijkt bij een goal. Opening = echte uitzendtune (4,9 s,
  `jingle_382`), presentator zet in op de laatste klank. Vocale stationsjingle als scharnier naar het slot.
- **Slot**: 'De stelling luidt…' + één droge reactie. 'Nieuwe stelling doen?' wil Tom niet (wordt weggefilterd).
- **Goal-sequentie**: echt gejuich (Demucs, commentator eruit) + gegenereerde piek; 2 s niet ducken; 3 s later
  een spreekkoor. Stadion-fundament = alle bedden gestapeld (breed, eigen startpunt) zodat het nooit stilvalt.
- **Echte kruiderij** (`geluiden/echt/`): 'Mooie goal.' (Maduro), 'Ja hè?' (Henry), 'Nee, daar hebben we geen
  tijd voor.' (Borst) — max 2 per fragment, het LLM kiest.

## Stemmen: Voxtral (standaard), ElevenLabs als optie
**Toms oordeel gaat boven elke meting.** ElevenLabs v4 scoorde hogere sprekergelijkenis (0,72–0,80 vs 0,46–0,65)
maar klonk 'heel kinderachtig' en niet als de echte Langs de Lijn-verslaggevers; Voxtral 'veel beter'. Een
embedding meet klankkleur, niet of het klinkt als een echte radioverslaggever — kies nooit een engine op die
meting. `--engine elevenlabs` blijft mogelijk (6 klonen in de slots, similarity 0,95, style ≤0,35); ±1.500 tekens
per fragment. De 154 oude klonen zijn geparkeerd (backup data/stemmenbank; `scripts/stemmenbank.py activeer`).

## Het script moet echt klinken (Toms kern: 'zoveel mogelijk echt op Langs de Lijn laten lijken')
- **Echte fragmenten als maatstaf**: `voorbeelden()` haalt 8 echte overdrachten uit het transcript en zet ze
  in de prompt (toon, lengte, droogheid). De stelling + droge Borst-reactie is het voorbeeld van hoe het moet.
- **Eindredactie** (`eindredactie()`, standaard bij nieuw script; `--redactie` op een bestaand script): tweede
  Claude-pass als NOS-eindredacteur die alleen kinderachtige/AI-achtige/amateuristische zinnen herschrijft.
  Bewaakt dat alle kindernamen blijven; goal-uitroepen houden hun uitroepteken.
- **Nooit**: uitroepjes-stapels, 'weten niet wat ze zien', 'debuut om in te lijsten', 'gerend, gelachen en
  geleerd', 'in het bijzonder', uitleg van de grap, moraal.
- **Profromantiek**: alles speelt zich af alsof het een Eredivisie-topper in een profstadion is. Verslaggevers
  zitten 'in Maarn' (perstribune, langs het veld). NOOIT kantine, sportpark, parkeerplaats, dug-out.
- **Clubnamen** zoals echte verslaggevers: liefst 'Maarn-Maarsbergen'; afkortingen spaarzaam, nooit twee in één
  zin (Voxtral struikelde 4× over 'es-vee-em-em in zwart-wit, dee-vee-es-uu stond klaar').

## Nieuws en reclame (zoals de echte uitzending, elk heel uur)
Volgorde uit de structuuranalyse: programma → [NOS-nieuwstune 2,4 s] → nieuws → [nieuws-outro 3,3 s] →
[STER-tune] → spots → [overgangsping + Langs de Lijn-tune] → programma.
- Nieuws vooraf: echte aankondiging '…het NOS Journaal, Jennifer Okkeloen' (`jingle_10813`), gekloonde Jennifer,
  echte nieuws-outro (`nieuws_uit.wav`), dán pas de Langs de Lijn-opening.
- Reclame: `ster_in.wav` → direct de spot op een muziekbed (`reclamebed.mp3`, ElevenLabs Music; de 'ta-da'
  valt net na het laatste woord) → `ster_uit.wav` (ping + tune) → 'We zijn terug…'. Alleen na een
  afgeronde overdracht ('Eerst even de reclame'), nooit binnen twee segmenten na een goal (`orden()` verplaatst
  hem anders naar vóór het slot). Tune en stadion staan stil tijdens nieuws en reclame.
- Jennifer-valkuil: onder het nieuwslezer-label zaten reclamestemmen → de eerste kloon was een man. Nu verankerd
  aan de uiting direct na 'Nu het NOS Journaal, Jennifer Okkeloen'; medoid + uitschieters eruit, F0-check
  (~175 Hz). `omroep.py` weigert een referentie die in toonhoogte afwijkt.

## Valkuilen (elk kostte een ronde)
- **Eenpass-loudnorm = AGC**: strijkt alle dynamiek glad (−20 dB overal, LRA 1,8). Nu: vaste gain + alimiter.
- **Whisper gooit een venster dat met muziek begint weg** ('MUZIEK', 'Reclame?') → valse verstaanbaarheidsgaten.
  Jury gebruikt `_tijden` (door de mixer in het script gezet) en vensters van 14 s op spraakbegin.
- **gpt-audio hallucineert bij structuurvragen** ('welke jingles zitten hierin, met tijden?'): segmenten tot 30 s
  in een knipsel van 2 s. Voor jingles/overgangen werkt deterministisch beter: (1) Claude labelt het transcript
  (`structuur.py`), (2) wat in de uitzending telkens IDENTIEK terugkomt is zender-imaging (mel-vergelijking
  tussen gelijksoortige overgangen), (3) tune-sjabloon + energie-/klankkleurdips voor grenzen. gpt-audio alleen
  voor ja/nee-categorie (reclame/nieuws: 31/31) — en ook niet om takes te rangschikken.
- **Voxtral ontspoort soms** (14 woorden → 45 s gebrabbel, of afgekapt). `spreek()` bewaakt het tempo
  (1,1–4,5 w/s; korte zinnen tot 5,6) en genereert opnieuw; blijft het afgeraffeld, dan rekt het op naar
  ±3,8 w/s. Lange zinnen moeten ≥1,8 w/s halen (anders gaten), en stiltes >0,6 s in een take worden ingekort
  tot 0,3 s (`kort_pauzes`). Struikelt Voxtral hardnekkig over een woordcombinatie ('Mark, hoe is het' → 'Marco is'), herformuleer
  die zin in het script-JSON en hermix (DVSU v1: 'Hoe gaat het daar, Mark?').
- **Openingsmoment uit het formulier**: zet in 'bijzonder' expliciet 'OPEN het programma met …' — het LLM volgt dat
  (DVSU: de aftrap rechtstreeks in het doel → VAR in de studio keurt af).
- **Het script-LLM negeert de woordlimiet** → automatische inkortronde (tool_result 'te lang') tot ≤1,2× doel.
- **Het LLM vult gaten in** (wie keepte, de stand) → expliciete promptregels; altijd het script nalezen.
- **Afkortingen**: 'SVMM JO8-2' werd 'S.E.V.M.M. God A.O.'. `UITSPRAAK` (es-vee-em-em, es-vee) + prompt: teamcode
  nooit noemen. Nieuwe afkorting? Voeg een regel toe aan `UITSPRAAK` in maak.py.
- **Achtergrond te hard** maakt het rommelig: stem −17, publiek onder spraak −6 dB geduckt; muziek −11 dB.
- **ElevenLabs Voice Isolator** weigert < 4,6 s → `bouw.isoleer()` vult aan met stilte.
- Starter-abo = 10 clone-slots: NIET nodig, Voxtral kloont per aanroep uit een sample (`stemmen/*.mp3`).
- Sonnet 5.5: geen geforceerde `tool_choice`; `segmenten` komt soms als JSON-string terug (wordt opgevangen).
- pyannote print bij laden een lange torchcodec-waarschuwing: onschuldig (we geven audio als tensor mee).

## Materiaal (eenmalig per uitzending, gecached)
Bron: NOS Langs de Lijn 8-11-2026 (5 uur, `bron/`). Pijplijn, alleen opnieuw bij een nieuwe uitzending:
`transcribeer` (AssemblyAI + sprekers) → `oogst` (Claude koppelt namen) → `advies` (pyannote) → `luister`
(gpt-audio: reclame/nieuws) → keuring door Tom (preview `keuring`) → `bouw` (isolator, Demucs, jingles op
woordtijden + tune-sjabloon) → `refs` (kalm = Toms keuze; opbouw/goal automatisch) → `structuur` (Claude labelt
elke uiting, vindt overgangen) → `omroep` (Jennifer, reclamestem, nieuws-outro, STER-in/uit) → `kruiderij` → `stijl`.
Nieuwe tunes/samples nodig? Eerst automatisch (structuur + herhaling + sjabloon); Tom helpt alleen als dat faalt.
Stemmen: Henry Schut, Hugo Borst (studio), Richard van der Maden, Mark Kloostra, Jan Vincent van Zuiden
(verslaggevers), Jennifer Okkeloen (nieuws), een reclamestem. Kloongelijkenis 0,5–0,64 (herkenbaar, niet perfect).
