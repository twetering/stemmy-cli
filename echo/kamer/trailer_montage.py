"""Montage van de trailer: vijf opgenomen scènes, overvloeiers, de sfeerdrone eronder, en een adres op het eind."""
from __future__ import annotations

import subprocess
from pathlib import Path

KAMER = Path(__file__).resolve().parent
FONT = KAMER / "vr" / "lib" / "geist.ttf"
BED = KAMER / "vr" / "geluid" / "spanning.mp3"

# (scène, vanaf, tot): de stukken die we gebruiken, in volgorde
STUKKEN = [("open", 0.0, 14.2), ("ontwijk", 0.6, 11.4), ("gehoor", 0.3, 11.6), ("archief", 0.2, 10.6), ("slot", 0.0, 11.0)]
OVER = 0.8          # overvloeier in seconden


def monteer(uit_map: Path) -> Path:
    args, f = [], []
    for i, (s, a, b) in enumerate(STUKKEN):
        args += ["-i", str(uit_map / s / "scene.mp4")]
        f.append(f"[{i}:v]trim={a}:{b},setpts=PTS-STARTPTS,fps=30,format=yuv420p[v{i}]")
        f.append(f"[{i}:a]atrim={a}:{b},asetpts=PTS-STARTPTS,aresample=48000[a{i}]")
    duren = [b - a for _, a, b in STUKKEN]
    v, a, t = "v0", "a0", duren[0]
    for i in range(1, len(STUKKEN)):
        off = t - OVER
        f.append(f"[{v}][v{i}]xfade=transition=fadeblack:duration={OVER}:offset={off:.3f}[vx{i}]")
        f.append(f"[{a}][a{i}]acrossfade=d={OVER}:c1=tri:c2=tri[ax{i}]")
        v, a, t = f"vx{i}", f"ax{i}", t + duren[i] - OVER
    totaal = t
    # adres en platform op het eind, klein, in Geist: het enige wat niet uit de ruimte zelf komt
    tekst = "echokamer.stemmy.nl"
    onder = "Meta Quest · of gewoon in je browser · met koptelefoon"
    f.append(f"[{v}]fade=t=in:st=0:d=1.2,fade=t=out:st={totaal - 1.4:.2f}:d=1.4,"
             f"drawtext=fontfile='{FONT}':text='{tekst}':fontcolor=0xd8d4ca:fontsize=30:x=(w-tw)/2:y=h*0.62:"
             f"alpha='if(lt(t,{totaal - 5.5:.2f}),0,min(1,(t-{totaal - 5.5:.2f})/1.2))',"
             f"drawtext=fontfile='{FONT}':text='{onder}':fontcolor=0x8f8b82:fontsize=20:x=(w-tw)/2:y=h*0.62+48:"
             f"alpha='if(lt(t,{totaal - 5:.2f}),0,min(1,(t-{totaal - 5:.2f})/1.2)*0.9)'[vuit]")
    # de drone ligt eronder, zacht, en zwelt aan naar het slot
    args += ["-stream_loop", "-1", "-i", str(BED)]
    n = len(STUKKEN)
    f.append(f"[{n}:a]atrim=0:{totaal:.2f},asetpts=PTS-STARTPTS,aresample=48000,"
             f"volume='0.16+0.14*t/{totaal:.2f}':eval=frame,afade=t=in:d=2.5,afade=t=out:st={totaal - 2.5:.2f}:d=2.5[bed]")
    f.append(f"[{a}][bed]amix=inputs=2:duration=first:normalize=0,afade=t=out:st={totaal - 1.2:.2f}:d=1.2,"
             f"loudnorm=I=-15:TP=-1.5:LRA=13[auit]")
    uit = uit_map / "echokamer_trailer.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, "-filter_complex", ";".join(f),
                    "-map", "[vuit]", "-map", "[auit]", "-c:v", "libx264", "-crf", "18", "-preset", "slow", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", "-t", f"{totaal:.2f}", str(uit)], check=True)
    print(f"  ✓ {uit} · {totaal:.1f} s")
    return uit
