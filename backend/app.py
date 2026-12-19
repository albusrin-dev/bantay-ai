import json
import secrets
import os
import sqlite3
import subprocess
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path
from threading import RLock
from typing import Annotated, Literal
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import codex, output
from . import intelligence as ai
from . import measure as m

ROOT = m.ASSETS.parent
load_dotenv(ROOT / ".env")
DATA = Path(os.getenv("BANTAY_DATA", ROOT / "data")).resolve()
DATA.mkdir(exist_ok=True, parents=True)
app = FastAPI(title="BANTAY AI", docs_url=None, redoc_url=None)
origins = ["http://127.0.0.1:3000", "http://localhost:3000"]
pairing = os.environ.pop("BANTAY_PAIRING", "")
secrets_view = os.environ.pop("BANTAY_VIEW", "") or secrets.token_hex(32)
if pairing:
    origins = ["https://bantay-ai-tau.vercel.app"]
app.add_middleware(
    CORSMiddleware,
    allow_private_network=bool(pairing),
    allow_origins=origins,
    allow_methods=["GET", "POST", "PUT", "HEAD"],
    allow_headers=["*"],
)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"]
)
pool = ThreadPoolExecutor(max_workers=2)
lock = RLock()
jobs = {}
renders = {}


@app.middleware("http")
async def source(request: Request, call_next):
    if request.headers.get("origin") not in [
        None,
        *origins,
        "http://127.0.0.1:8741",
        "http://localhost:8741",
    ]:
        return JSONResponse({"detail": "Local requests only"}, 403)
    if pairing and request.method != "OPTIONS":
        key = request.headers.get("x-bantay-session", "")
        path = request.url.path
        if request.method in ("GET", "HEAD") and (
            path.startswith("/api/media/") or path.endswith("/report")
            or path.startswith("/api/exports/")
        ):
            signed = secrets.compare_digest(
                request.query_params.get("view", "").encode(),
                secrets_view.encode(),
            )
        else:
            signed = False
        if not signed and not secrets.compare_digest(key.encode(), pairing.encode()):
            return JSONResponse({"detail": "Restart the web companion."}, 403)
    if request.method in ("POST", "PUT") and request.headers.get("x-bantay") != "1":
        return JSONResponse({"detail": "Missing local request header"}, 403)
    return await call_next(request)


@contextmanager
def db():
    conn = sqlite3.connect(DATA / "cases.sqlite", timeout=30)
    try:
        with conn:
            yield conn
    finally:
        conn.close()


with db() as conn:
    conn.execute(
        "CREATE TABLE IF NOT EXISTS cases(id TEXT PRIMARY KEY, body TEXT NOT NULL)"
    )


def save(d):
    with db() as conn:
        conn.execute(
            "INSERT INTO cases VALUES(?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
            (d["id"], json.dumps(d, allow_nan=False)),
        )


def get(key):
    if key in ("demo", "prior"):
        return json.loads((m.ASSETS / f"{key}.ready.json").read_text())
    with db() as conn:
        row = conn.execute("SELECT body FROM cases WHERE id=?", (key,)).fetchone()
    if not row:
        raise HTTPException(404, "Recording not found")
    return json.loads(row[0])


def video(key):
    return (m.ASSETS if key in ("demo", "prior") else DATA) / f"{key}.mp4"


def check_idle(key):
    if key in ("demo", "prior"):
        raise HTTPException(
            400, "Tutorial recordings are read-only. Upload a recording to edit."
        )
    if key in jobs:
        raise HTTPException(409, "Wait for processing to finish.")


def require_codex():
    if not codex.signed_in():
        raise HTTPException(409, codex.LOGIN)


class HealthCheck(codex.Schema):
    result: str


@app.post("/api/codex/test")
def test_astra():
    require_codex()
    try:
        result, _ = codex.ask("Reply with OK in result.", HealthCheck, timeout=75)
        if result.result != "OK":
            raise codex.CodexError(codex.INVALID)
    except codex.CodexError as exc:
        raise HTTPException(503, str(exc)) from None
    return {"model": codex.MODEL, "effort": codex.EFFORT, "verified": True}


def process(d, src=None, cloud=False, lang="auto", prev=None):
    key = d["id"]

    def progress(message):
        jobs[key] = message

    try:
        if src:
            progress("Preparing video")
            d.update(m.normalize(src, video(key)))
            d["status"] = "Ready"
            save(d)
            if d["hasAudio"]:
                progress("Measuring audio")
                d["audio"] = m.audio(video(key), d["duration"])
                save(d)
            progress("Locating faces")
            d.update(
                m.faces(video(key), d, lambda p: progress(f"Tracking faces · {p}%"))
            )
            save(d)
        if prev:
            progress("Comparing statements")
            pairs = ai.compare(prev, d)
            if get(prev["id"])["segments"] != prev["segments"]:
                raise ValueError("The earlier transcript changed. Compare again.")
            d["comparisons"] = pairs + [
                c for c in d["comparisons"] if c["previous"] != prev["id"]
            ]
            d["compared"] = prev["id"]
        elif cloud:
            progress("Checking Astra access")
            ai.analyze(d, video(key), progress, lang)
        d["error"] = ""
    except Exception as exc:  # noqa: BLE001 - isolate worker errors, keep raw provider responses private
        if isinstance(exc, subprocess.CalledProcessError):
            d["error"] = (
                "FFmpeg could not read the media. Check the format and duration."
            )
        elif type(exc) in (ValueError, codex.CodexError):
            d["error"] = str(exc)[:220]
        else:
            d["error"] = (
                f"{jobs.get(key)} stopped ({type(exc).__name__}). Check the server configuration or retry."
            )
        if not d.get("duration"):
            d["status"] = "Failed"
    finally:
        if src:
            src.unlink(missing_ok=True)
        d["analyzed"] = datetime.now().astimezone().isoformat(timespec="minutes")
        if d.get("duration"):
            d["claims"].sort(key=lambda c: c["t"])
            d["speech"] = m.words(d["segments"], d["duration"])
        with lock:
            try:
                save(d)
            finally:
                jobs.pop(key, None)


def submit(d, **kw):
    jobs[d["id"]] = "Queued"
    pool.submit(process, d, **kw)
    return {"id": d["id"]}


@app.get("/api/library")
def library():
    with db() as conn:
        items = [
            {"id": k, "name": n, "date": dt, "duration": t, "status": jobs.get(k, s)}
            for k, n, dt, t, s in conn.execute(
                "SELECT id,json_extract(body,'$.name'),json_extract(body,'$.date'),json_extract(body,'$.duration'),json_extract(body,'$.status') FROM cases ORDER BY rowid DESC"
            )
        ]
    for key in ("demo", "prior"):
        d = get(key)
        items.append(
            {k: d[k] for k in ("id", "name", "date", "duration", "demo", "status")}
        )
    return {"ai": codex.signed_in(), "items": items}


@app.post("/api/upload")
def upload(
    file: Annotated[UploadFile, File()],
    recorded: Annotated[date | None, Form()] = None,
    cloud: Annotated[bool, Form()] = False,
    lang: Annotated[str, Form()] = "auto",
):
    if cloud:
        require_codex()
    name = Path(file.filename or "untitled")
    if name.suffix.lower() not in [".mp4", ".mov", ".webm"]:
        raise HTTPException(400, "Use MP4, MOV or WebM.")
    key = uuid4().hex
    src = DATA / (key + ".upload")
    try:
        with src.open("wb") as out:
            while chunk := file.file.read(1024 * 1024):
                if out.tell() + len(chunk) > 2 * 1024**3:
                    raise HTTPException(413, "Maximum size is 2 GB.")
                out.write(chunk)
        d = {
            "id": key,
            "name": name.stem[:150],
            "date": recorded.isoformat() if recorded else "",
            "status": "Preparing",
            "segments": [],
            "claims": [],
            "comparisons": [],
            "tracks": [],
            "edges": [],
            "audio": {},
            "speech": {"events": []},
        }
        save(d)
        return submit(d, src=src, cloud=cloud, lang=lang)
    except Exception:
        src.unlink(missing_ok=True)
        raise


@app.get("/api/case/{key}")
def detail(key: str):
    d = get(key)
    d["job"] = jobs.get(key)
    if not d["job"] and d["status"] == "Preparing":
        d.update(status="Failed", error="Processing interrupted. Re-upload this video.")
    return d


@app.get("/api/jobs/{key}")
def job(key: str):
    return {"job": jobs.get(key)}


@app.get("/api/media/{key}")
def media(key: str):
    if key not in ("demo", "prior"):
        with db() as conn:
            if not conn.execute("SELECT 1 FROM cases WHERE id=?", (key,)).fetchone():
                raise HTTPException(404, "Recording not found")
    if not video(key).exists():
        raise HTTPException(404, "Video not ready")
    return FileResponse(video(key), media_type="video/mp4")


class Segment(BaseModel):
    t: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(gt=0, allow_inf_nan=False)
    speaker: str = Field(max_length=80)
    text: str = Field(min_length=1, max_length=8000)


@app.put("/api/case/{key}/transcript")
def transcript(key: str, rows: list[Segment]):
    with lock:
        check_idle(key)
        d = get(key)
        if (
            not rows
            or len(rows) > 30000
            or any(
                s.end <= s.t
                or s.end > d.get("duration", 0) + 0.01
                or not s.text.strip()
                for s in rows
            )
        ):
            raise HTTPException(
                400, "Check the subtitle text and time range against the recording."
            )
        d.update(
            segments=[s.model_dump() for s in sorted(rows, key=lambda s: s.t)],
            claims=[],
            comparisons=[],
            compared=None,
            transcriber="Edited",
            error="",
        )
        d.pop("model", None)
        d.pop("resume", None)
        d["speech"] = m.words(d["segments"], d["duration"])
        # Avoid leaving stale quoted text in other reports.
        with db() as conn:
            for other, body in conn.execute(
                "SELECT id,body FROM cases WHERE id!=?", (key,)
            ):
                obj = json.loads(body)
                if any(c["previous"] == key for c in obj["comparisons"]):
                    check_idle(other)
                    obj["comparisons"] = [
                        c for c in obj["comparisons"] if c["previous"] != key
                    ]
                    obj["compared"] = None
                    conn.execute(
                        "UPDATE cases SET body=? WHERE id=?", (json.dumps(obj), other)
                    )
        save(d)
        return d


@app.post("/api/case/{key}/ai")
def analyze(key: str, lang: str = "auto"):
    with lock:
        require_codex()
        check_idle(key)
        d = get(key)
        if d["status"] != "Ready":
            raise HTTPException(409, "Video not ready.")
        return submit(d, cloud=True, lang=lang)


@app.post("/api/case/{key}/compare/{other}")
def compare(key: str, other: str, local: bool = False):
    with lock:
        check_idle(key)
        check_idle(other)
        d = get(key)
        prev = get(other)
        if other == key or not d["segments"] or not prev["segments"]:
            raise HTTPException(400, "Choose two transcribed recordings.")
        if d["date"] and prev["date"] and d["date"] < prev["date"]:
            raise HTTPException(400, "The previous recording has a later date.")
        if local:
            matches = ai.compare_numbers(prev, d)
            d["comparisons"] = matches + [
                c for c in d["comparisons"] if c["previous"] != other
            ]
            d.update(
                compared=other,
                analyzed=datetime.now().astimezone().isoformat(timespec="minutes"),
            )
            save(d)
            return {"id": key, "matches": len(matches)}
        require_codex()
        return submit(d, prev=prev)


@app.get("/api/case/{key}/report")
def report(key: str, track: int = 0):
    d = get(key)
    if not d.get("duration") or key in jobs:
        raise HTTPException(409, "Wait for processing to finish.")
    return Response(
        output.report(d, track),
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="Bantay-' + key + '.pdf"'
        },
    )


class Options(BaseModel):
    start: float = Field(ge=0, allow_inf_nan=False)
    end: float = Field(gt=0, allow_inf_nan=False)
    layout: Literal["portrait", "square", "wide"]
    brand: str = Field(max_length=36, default="")
    mesh: bool = True
    track: int = Field(default=0, ge=0)
    reviewed: bool = False


@app.post("/api/case/{key}/export")
def export(key: str, o: Options):
    d = get(key)
    if key in jobs or not d.get("duration"):
        raise HTTPException(409, "Wait for processing to finish.")
    if o.end - o.start < 0.2 or o.end > d["duration"] + 0.01:
        raise HTTPException(400, "Choose at least 0.2 s within the video.")
    if (d["claims"] or d["comparisons"]) and not o.reviewed:
        raise HTTPException(400, "Review the evidence and clip context first.")
    token = uuid4().hex

    def worker():
        try:
            output.render(
                d,
                video(key),
                DATA / (token + ".export.mp4"),
                o,
                lambda p: renders.update({token: p}),
            )
            renders[token] = 100
        except (
            OSError,
            RuntimeError,
            ValueError,
            IndexError,
            KeyError,
            subprocess.SubprocessError,
        ):
            renders[token] = -1

    renders[token] = 0
    pool.submit(worker)
    return {"id": token}


@app.get("/api/exports/{token}")
def result(token: str, download: bool = False):
    if token not in renders:
        raise HTTPException(404, "Render not found")
    if download and renders[token] == 100:
        return FileResponse(
            DATA / (token + ".export.mp4"),
            media_type="video/mp4",
            filename="Bantay-clip.mp4",
        )
    return {"progress": renders[token]}
