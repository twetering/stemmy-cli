"""
gehoord.de als bron: inloggen (OAuth met PKCE) en de MCP-tools aanroepen.

Netjes voor gehoord.de:
- hooguit TEGELIJK verzoeken tegelijk, met MIN_GAP seconden tussen de starts (Poort);
- hooguit MAX_PER_MIN nieuwe zoekvragen per minuut;
- bij 429 of 503 wachten we Retry-After af en proberen we één keer opnieuw;
- zoekresultaten blijven ZOEK_TTL op schijf, zodat hetzelfde woord gehoord.de niet opnieuw raakt.
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import secrets
import threading
import time
from collections import deque
from pathlib import Path
from urllib.parse import urlencode

import requests

BASE = "https://gehoord.de"
MCP_URL = f"{BASE}/api/mcp"
SCOPE = "transcripts:read"

DATA = Path(__file__).resolve().parent / "data"
TOKEN = DATA / "gehoord_token.json"
ZOEKCACHE = DATA / "zoek"

MIN_GAP = 0.3          # seconden tussen het begin van twee verzoeken aan gehoord.de
TEGELIJK = 1           # gehoord.de handelt zoekvragen toch na elkaar af; tegelijk sturen helpt niet
ZOEK_TTL = 3 * 86400   # zo lang blijft een zoekresultaat geldig (wat gezegd is, blijft gezegd)
MAX_PER_MIN = 40       # nieuwe zoekvragen per minuut, over alle bezoekers samen


class TeDruk(Exception):
    pass


class NietIngelogd(Exception):
    pass


# ── poort: één tegelijk, met tussenruimte ────────────────────────────────

class Poort:
    """Hooguit `n` verzoeken tegelijk, en tussen twee starts minstens `gap` seconden."""
    def __init__(self, gap: float, n: int):
        self.gap = gap
        self._sem = threading.Semaphore(n)
        self._start = threading.Lock()
        self._laatst = 0.0
        self.teller = 0

    def __enter__(self):
        self._sem.acquire()
        with self._start:
            wacht = self._laatst + self.gap - time.monotonic()
            if wacht > 0:
                time.sleep(wacht)
            self._laatst = time.monotonic()
            self.teller += 1

    def __exit__(self, *a):
        self._sem.release()


_poort = Poort(MIN_GAP, TEGELIJK)
_http = requests.Session()
_http.headers["User-Agent"] = "echokamer/0.1"


# ── OAuth ────────────────────────────────────────────────────────────────

_pending: dict[str, dict] = {}   # state → {verifier, redirect, client_id}


def _lees_token() -> dict | None:
    return json.loads(TOKEN.read_text()) if TOKEN.exists() else None


def _schrijf_token(t: dict):
    DATA.mkdir(parents=True, exist_ok=True)
    TOKEN.write_text(json.dumps(t, indent=1))
    TOKEN.chmod(0o600)


def ingelogd() -> bool:
    return _lees_token() is not None


def login_url(redirect: str) -> str:
    """Registreer (eenmalig) een client en geef de URL waar de gebruiker inlogt."""
    t = _lees_token() or {}
    client_id = t.get("client_id") if t.get("redirect") == redirect else None
    if not client_id:
        r = _http.post(f"{BASE}/api/oauth/register", json={
            "client_name": "Echokamer",
            "redirect_uris": [redirect],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
            "scope": SCOPE,
        }, timeout=15)
        r.raise_for_status()
        client_id = r.json()["client_id"]
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    state = secrets.token_urlsafe(16)
    _pending[state] = dict(verifier=verifier, redirect=redirect, client_id=client_id)
    return f"{BASE}/oauth/authorize?" + urlencode(dict(
        response_type="code", client_id=client_id, redirect_uri=redirect, scope=SCOPE,
        state=state, code_challenge=challenge, code_challenge_method="S256", resource=MCP_URL))


def login_terug(code: str, state: str):
    p = _pending.pop(state, None)
    if not p:
        raise ValueError("onbekende state; begin opnieuw met inloggen")
    r = _http.post(f"{BASE}/api/oauth/token", data=dict(
        grant_type="authorization_code", code=code, redirect_uri=p["redirect"],
        client_id=p["client_id"], code_verifier=p["verifier"], resource=MCP_URL), timeout=15)
    r.raise_for_status()
    _bewaar(r.json(), p["client_id"], p["redirect"])


def _bewaar(antwoord: dict, client_id: str, redirect: str, oud: dict | None = None):
    _schrijf_token(dict(
        client_id=client_id, redirect=redirect,
        access_token=antwoord["access_token"],
        refresh_token=antwoord.get("refresh_token") or (oud or {}).get("refresh_token"),
        verloopt=time.time() + int(antwoord.get("expires_in", 3600)) - 60))


_ververs_lock = threading.Lock()


def _access_token(forceer: bool = False) -> str:
    with _ververs_lock:
        t = _lees_token()
        if not t:
            raise NietIngelogd()
        if not forceer and time.time() < t.get("verloopt", 0):
            return t["access_token"]
        if not t.get("refresh_token"):
            raise NietIngelogd()
        r = _http.post(f"{BASE}/api/oauth/token", data=dict(
            grant_type="refresh_token", refresh_token=t["refresh_token"],
            client_id=t["client_id"], resource=MCP_URL), timeout=15)
        if r.status_code in (400, 401):
            TOKEN.unlink(missing_ok=True)
            raise NietIngelogd()
        r.raise_for_status()
        _bewaar(r.json(), t["client_id"], t["redirect"], oud=t)
        return _lees_token()["access_token"]


# ── MCP (streamable HTTP, JSON-RPC) ──────────────────────────────────────

_sessie: str | None = None
_rpc_id = 0


def _post(bericht: dict, token: str) -> requests.Response:
    h = {"Authorization": f"Bearer {token}", "Content-Type": "application/json",
         "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18"}
    if _sessie:
        h["Mcp-Session-Id"] = _sessie
    for poging in range(2):
        with _poort:
            r = _http.post(MCP_URL, json=bericht, headers=h, timeout=20)
        if r.status_code in (429, 503) and poging == 0:
            wacht = min(float(r.headers.get("Retry-After", 5) or 5), 30)
            print(f"  ⏳ gehoord.de vraagt om rust ({r.status_code}), {wacht:.0f} s wachten", flush=True)
            time.sleep(wacht)
            continue
        return r
    return r


def _uitpakken(r: requests.Response) -> dict:
    if "text/event-stream" in r.headers.get("Content-Type", ""):
        laatste = None
        for regel in r.text.splitlines():
            if regel.startswith("data:"):
                laatste = json.loads(regel[5:].strip())
        return laatste or {}
    return r.json() if r.content else {}


def _rpc(method: str, params: dict | None = None, notificatie: bool = False) -> dict:
    global _rpc_id
    bericht = {"jsonrpc": "2.0", "method": method}
    if params is not None:
        bericht["params"] = params
    if not notificatie:
        _rpc_id += 1
        bericht["id"] = _rpc_id
    token = _access_token()
    r = _post(bericht, token)
    if r.status_code == 401:
        r = _post(bericht, _access_token(forceer=True))
    if r.status_code == 401:
        raise NietIngelogd()
    r.raise_for_status()
    return {} if notificatie else _uitpakken(r)


_init_lock = threading.Lock()


def _zorg_voor_sessie():
    global _sessie
    with _init_lock:
        if _sessie is not None:
            return
        token = _access_token()
        bericht = {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "echokamer", "version": "0.1"}}}
        r = _post(bericht, token)
        if r.status_code == 401:
            r = _post(bericht, _access_token(forceer=True))
        r.raise_for_status()
        _sessie = r.headers.get("Mcp-Session-Id", "")
        _rpc("notifications/initialized", notificatie=True)


def tool(naam: str, **args) -> dict:
    """Roep een MCP-tool aan; geeft het ruwe result (content + evt. structuredContent)."""
    global _sessie
    _zorg_voor_sessie()
    antwoord = _rpc("tools/call", {"name": naam, "arguments": args})
    if "error" in antwoord and "sessi" in json.dumps(antwoord["error"]).lower():
        _sessie = None                      # sessie verlopen: één keer opnieuw
        _zorg_voor_sessie()
        antwoord = _rpc("tools/call", {"name": naam, "arguments": args})
    if "error" in antwoord:
        raise RuntimeError(f"gehoord.de: {antwoord['error']}")
    return antwoord.get("result", {})


def tekst(result: dict) -> str:
    return "\n".join(c.get("text", "") for c in result.get("content", []) if c.get("type") == "text")


# ── zoeken (gecachet) ────────────────────────────────────────────────────

_minuut: deque = deque()
_minuut_lock = threading.Lock()


def _cachepad(woord: str, limit: int) -> Path:
    return ZOEKCACHE / (re.sub(r"[^a-z0-9]+", "_", woord.lower()).strip("_")[:60] + f"_{limit}.json")


def in_cache(woord: str, limit: int = 20) -> dict | None:
    pad = _cachepad(woord, limit)
    if pad.exists() and time.time() - pad.stat().st_mtime < ZOEK_TTL:
        return json.loads(pad.read_text())
    return None


def zoek(woord: str, limit: int = 20) -> dict:
    """search_transcripts op één woord of woordgroep, gecachet op schijf."""
    if (r := in_cache(woord, limit)) is not None:
        return r
    pad = _cachepad(woord, limit)
    with _minuut_lock:
        nu = time.time()
        while _minuut and nu - _minuut[0] > 60:
            _minuut.popleft()
        if len(_minuut) >= MAX_PER_MIN:
            raise TeDruk()
        _minuut.append(nu)
    match = "phrase" if " " in woord.strip() else "all"
    result = tool("search_transcripts", q=woord, limit=limit, match=match)
    ZOEKCACHE.mkdir(parents=True, exist_ok=True)
    pad.write_text(json.dumps(result, ensure_ascii=False))
    return result


# ── transcripten: exacte begintijd en volledige tekst per fragment ───────
# De zoekresultaten geven alleen de minuut; het transcript geeft de seconde én het volgende
# fragment. Daarmee weet de knipper tot op een paar seconden waar een woord valt, en hoeft er
# maar ~12 s audio naar de STT in plaats van ~70 s.

TRANSCRIPTEN = DATA / "transcript"
_KOP_DEBAT = re.compile(r"· (\d\d-\d\d-\d{4}) \d\d:\d\d · (\w+)")
_FRAG = re.compile(r"^\[(\d\d):(\d\d):(\d\d)\] (.+?) — https://gehoord\.de/beraadslagingen/\d+\?segment=(\d+)\s*$")
_tr_lock: dict[str, threading.Lock] = {}


def _tr_pad(debat: str) -> Path:
    return TRANSCRIPTEN / f"{re.sub(r'[^0-9A-Za-z-]', '', str(debat))}.json"


def transcript_in_cache(debat: str) -> dict | None:
    p = _tr_pad(debat)
    if not p.exists():
        return None
    d = json.loads(p.read_text())
    if d.get("klaar") or time.time() - p.stat().st_mtime < 1800:     # lopend debat: na een half uur opnieuw
        return d
    return None


def transcript(debat: str) -> dict:
    """{'klaar': bool, 'fragmenten': {segment: {t (iso), eind (iso|None), spreker, tekst}}}, gecachet op schijf."""
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo
    if (d := transcript_in_cache(debat)) is not None:
        return d
    with _tr_lock.setdefault(str(debat), threading.Lock()):
        if (d := transcript_in_cache(debat)) is not None:
            return d
        NL = ZoneInfo("Europe/Amsterdam")
        frags, dag, vorige, offset, klaar = [], None, None, 0, False
        for _ in range(40):
            t = tekst(tool("get_transcript", debate_id=int(debat) if str(debat).isdigit() else debat,
                           offset=offset, max_chars=100000))
            if dag is None:
                m = _KOP_DEBAT.search(t)
                if not m:
                    raise RuntimeError(f"transcript {debat}: geen datum")
                dag, klaar = datetime.strptime(m[1], "%d-%m-%Y").replace(tzinfo=NL), m[2] == "afgelopen"
            cur = None
            for regel in t.splitlines():
                if m := _FRAG.match(regel):
                    tijd = dag.replace(hour=int(m[1]), minute=int(m[2]), second=int(m[3]))
                    if vorige and tijd < vorige - timedelta(hours=6):      # over middernacht
                        dag += timedelta(days=1); tijd += timedelta(days=1)
                    vorige = tijd
                    cur = dict(seg=m[5], t=tijd, spreker=m[4], tekst=[])
                    frags.append(cur)
                elif cur is not None and regel.strip() and not regel.startswith("— Vervolg"):
                    cur["tekst"].append(regel.strip())
            v = re.search(r"— Vervolg.*?offset=(\d+)", t)
            if not v:
                break
            offset = int(v[1])
        uit = {}
        for i, f in enumerate(frags):
            eind = frags[i + 1]["t"] if i + 1 < len(frags) else None
            uit[f["seg"]] = dict(t=f["t"].isoformat(), eind=eind.isoformat() if eind else None,
                                 spreker=f["spreker"], tekst=" ".join(f["tekst"]))
        d = dict(klaar=klaar, fragmenten=uit)
        TRANSCRIPTEN.mkdir(parents=True, exist_ok=True)
        _tr_pad(debat).write_text(json.dumps(d, ensure_ascii=False))
        return d
