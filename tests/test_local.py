import time
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from backend import app as api
from backend import intelligence as ai
from backend import measure as m


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api.codex, "signed_in", lambda: False)
    monkeypatch.setattr(api, "DATA", tmp_path)
    with api.db() as c:
        c.execute("CREATE TABLE cases(id TEXT PRIMARY KEY, body TEXT NOT NULL)")
    with TestClient(api.app, headers={"X-Bantay": "1"}) as cl:
        yield cl


def test_astra_health_check(client, monkeypatch):
    monkeypatch.setattr(api.codex, "signed_in", lambda: True)

    def answer(prompt, schema, timeout):
        assert "OK" in prompt and timeout > 0
        return schema(result="OK"), {}

    monkeypatch.setattr(api.codex, "ask", answer)
    assert client.get("/api/library").json()["ai"]
    assert client.post("/api/codex/test").json() == {
        "model": "gpt-6.3-astra",
        "effort": "max",
        "verified": True,
    }


def test_demo(client):
    d = client.get("/api/case/demo").json()
    assert d["still"] and d["tracks"] and d["audio"]["activity"] > 0
    assert len(d["claims"]) == 12 and all(
        s["text"] in [seg["text"] for seg in d["segments"]] for s in d["claims"]
    )
    assert (
        client.get("/api/media/demo", headers={"Range": "bytes=1-12"}).status_code
        == 206
    )
    assert not client.get("/api/library").json()["ai"]
    assert client.post("/api/codex/test").status_code == 409
    assert client.post("/api/case/demo/ai").status_code == 409
    assert (
        client.put("/api/case/demo/transcript", json=d["segments"]).status_code == 400
    )
    pdf = PdfReader(BytesIO(client.get("/api/case/demo/report").content))
    text = "\n".join(p.extract_text() for p in pdf.pages)
    assert (
        "FICTIONAL DEMO" in text
        and "Full transcript" in text
        and "Executive summary" in text
        and "2.4 billion" in text
    )
    assert any(p.get("/Annots") for p in pdf.pages)


def test_evidence_guard():
    assert ai.allowed("https://psa.gov.ph/data")
    for url in [
        "http://psa.gov.ph",
        "https://evilgov.ph",
        "https://psa.gov.ph.attacker.co",
        "https://psa.gov.ph@127.0.0.1",
        "file:///test",
        "javascript:alert(1)",
    ]:
        assert not ai.allowed(url)
    doc = {
        "title": "Fixture",
        "body": "An exact passage must be present in the retrieved material.",
        "url": "https://psa.gov.ph/",
    }
    response = ai.Assessment(
        status="Supported",
        reason="test",
        context="test",
        limits="test",
        sources=[
            ai.Citation(
                index=0, excerpt="an invented piece of evidence", published="May 2021"
            )
        ],
    )
    assert ai.validated(response, [doc])["status"] == "Unverified"
    response.sources[0].excerpt = doc["body"]
    assert ai.validated(response, [doc])["sources"][0]["date"] == "Date unavailable"


def test_metrics(tmp_path):
    raw = tmp_path / "test.wav"
    m.run(["-f", "lavfi", "-i", "sine=frequency=180:duration=2", raw])
    a = m.audio(raw, 2)
    assert abs(a["base"] - 180) < 4 and a["activity"] > 90
    assert {
        e["kind"]
        for e in m.words(
            [{"text": "um, I I think", "t": 1, "end": 3, "important": True}], 5
        )["events"]
    } == {"Filler", "Repeat", "Quote"}


@pytest.mark.parametrize("ext", ["mp4", "mov", "webm"])
def test_upload(client, tmp_path, ext):
    path = tmp_path / f"sample.{ext}"
    opts = (
        ["-c:v", "libvpx-vp9", "-deadline", "realtime", "-an"]
        if ext == "webm"
        else ["-c:v", "libx264", "-c:a", "aac"]
    )
    m.run(["-i", m.ASSETS / "demo.mp4", "-t", 2, "-vf", "scale=640:360", *opts, path])
    r = client.post(
        "/api/upload",
        files={"file": (path.name, path.read_bytes())},
        data={"recorded": "2025-03-04"},
    )
    key = r.json()["id"]
    for _ in range(240):
        if not client.get("/api/jobs/" + key).json()["job"]:
            break
        time.sleep(0.5)
    x = client.get("/api/case/" + key).json()
    assert not x.get("error") and x["status"] == "Ready", x.get("error")
    assert len(x["tracks"]) >= 1 and len(x["tracks"][0]["rows"]) > 10
    assert bool(x["audio"]) == (ext != "webm")
    assert not x["claims"] and not x.get("demo")
    row = {"t": 0.1, "end": 1.4, "text": "Testing, testing.", "speaker": "Speaker A"}
    edit = client.put("/api/case/" + key + "/transcript", json=[row])
    assert edit.json()["speech"]["events"][0]["kind"] == "Repeat"
    assert (
        client.put(
            "/api/case/" + key + "/transcript", json=[{**row, "end": 9}]
        ).status_code
        == 400
    )
    assert client.post("/api/case/" + key + "/ai").status_code == 409


@pytest.mark.parametrize(
    "layout,dims",
    [("portrait", (1080, 1920)), ("wide", (1920, 1080)), ("square", (1080, 1080))],
)
def test_export(client, layout, dims):
    opts = {"start": 12.5, "end": 13.6, "layout": layout, "brand": "Review"}
    route = "/api/case/demo/export"
    assert client.post(route, json=opts).status_code == 400
    token = client.post(route, json={**opts, "reviewed": True}).json()["id"]
    for _ in range(180):
        pct = client.get("/api/exports/" + token).json()["progress"]
        if pct in (-1, 100):
            break
        time.sleep(0.25)
    assert pct == 100
    info = m.info(api.DATA / (token + ".export.mp4"))
    assert (
        (info["width"], info["height"]) == dims
        and abs(info["duration"] - 1.1) < 0.09
        and info["hasAudio"]
    )


def test_bad_request(client):
    assert (
        client.post("/api/upload", files={"file": ("test.exe", b"bad")}).status_code
        == 400
    )
    assert (
        client.post(
            "/api/upload", headers={"Origin": "https://unknown.example"}
        ).status_code
        == 403
    )


def test_local_compare_and_edits(client):
    for key, amount in [("first", 20), ("second", 26)]:
        s = {
            "t": 0.5,
            "end": 3,
            "text": f"We opened {amount} new classrooms.",
            "speaker": "A",
        }
        api.save(
            {
                "id": key,
                "name": key,
                "date": "",
                "duration": 8,
                "segments": [s],
                "comparisons": [],
            }
        )
    route = "/api/case/second/compare/first"
    assert client.post(route).status_code == 409
    assert client.post(route + "?local=true").json()["matches"] == 1
    assert "20" in api.get("second")["comparisons"][0]["left"]["text"]
    assert client.put("/api/case/first/transcript", json=[s]).status_code == 200
    assert not api.get("second")["comparisons"]
    assert client.post(route + "?local=true").json()["matches"] == 0
