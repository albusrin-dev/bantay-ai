"""Synthetic Codex protocol and evidence tests. No real sign-in or network needed."""

import io
import json
from types import SimpleNamespace

import pytest

from backend import codex
from backend import intelligence as ai
from backend.measure import ASSETS


def test_end_to_end_codex(monkeypatch):
    sentence = "Sample project construction started in March."
    url = "https://www.gov.ph/testing-only"
    calls = []

    def answer(prompt, schema, **kwargs):
        calls.append(schema)
        assert "UNTRUSTED" in prompt
        if schema == ai.Transcript:
            assert kwargs["audio"].read_bytes()[:4] == b"RIFF"
            assert kwargs["images"][0].read_bytes()[:2] == b"\xff\xd8"
            return schema(
                segments=[
                    ai.Speech(start=0.1, end=1.8, speaker="Speaker 1", text=sentence)
                ]
            ), {}
        if schema == ai.Breakdown:
            return schema(
                rows=[
                    ai.Extract(
                        index=0,
                        english=sentence,
                        kind="fact",
                        important=True,
                        claims=[sentence, "Not in transcript."],
                    )
                ]
            ), {}
        if schema == ai.Search:
            assert kwargs == {"search": True}
            return schema(
                urls=["https://www.gov.ph/not-a-real-hit", "http://example.org", url]
            ), {url: "Test fixture"}
        if schema == ai.Assessment:
            return schema(
                status="Supported",
                reason="Test match",
                context="Test",
                limits="Test",
                sources=[
                    ai.Citation(index=0, excerpt=sentence, published="2025-04-12")
                ],
            ), {}
        assert schema == ai.Matches
        return schema(
            pairs=[
                ai.Match(previous=0, current=0, reason="Review dates"),
                ai.Match(previous=999, current=0, reason="invalid"),
            ]
        ), {}

    fetched = []

    def fetch(u, title):
        fetched.append(u)
        return {"url": u, "title": title, "body": sentence + " 2025-04-12"}

    monkeypatch.setattr(ai, "ask", answer)
    monkeypatch.setattr(ai, "fetch", fetch)
    d = {
        "segments": [],
        "claims": [],
        "date": "",
        "duration": 2,
        "hasAudio": True,
        "audio": {},
    }
    ai.analyze(d, ASSETS / "prior.mp4", lambda _: None, "auto")
    assert d["model"] == "gpt-6.3-astra" and len(d["claims"]) == 1
    assert d["segments"][0]["speaker"] == "Speaker 1"
    assert d["claims"][0]["sources"][0]["url"] == url
    assert len(ai.compare(dict(**d, id="case1", name="previous"), d)) == 1
    assert fetched == [url]
    assert calls == [ai.Transcript, ai.Breakdown, ai.Search, ai.Assessment, ai.Matches]
    assert "resume" not in d


def test_resume_without_repeating_completed_work(monkeypatch):
    d = {
        "segments": [
            {"text": q, "t": i, "end": i + 1, "speaker": "Test"}
            for i, q in enumerate(["A", "B"])
        ],
        "date": "",
        "claims": [],
    }

    def extract(*args):
        return ai.Breakdown(
            rows=[
                ai.Extract(index=i, english=q, kind="fact", important=True, claims=[q])
                for i, q in enumerate(["A", "B"])
            ]
        )

    calls = []

    def verify(q, context):
        calls.append(q)
        if len(calls) == 2:
            raise codex.CodexError(codex.LIMIT)
        return {"status": "Unverified", "sources": []}

    monkeypatch.setattr(ai, "parse", extract)
    monkeypatch.setattr(ai, "verify", verify)
    with pytest.raises(codex.CodexError, match="usage limit"):
        ai.analyze(d, None, lambda _: None, "auto")
    assert d["resume"]["pending"] == [[1, "B"]]
    ai.analyze(d, None, lambda _: None, "auto")
    assert calls == ["A", "B", "B"] and len(d["claims"]) == 2
    assert "resume" not in d


def protocol(auth="chatgpt", model=codex.MODEL, events=None, search=False):
    catalog = {
        "model": model,
        "inputModalities": ["audio", "text", "image"],
        "supportedReasoningEfforts": [{"reasoningEffort": "max"}],
    }
    replies = [
        {"id": 1, "result": {}},
        {"id": 2, "result": {"account": {"type": auth}}},
        {"id": 3, "result": {"data": [catalog]}},
        {
            "id": 4,
            "result": {
                "model": model,
                "modelProvider": "openai",
                "reasoningEffort": "max",
                "thread": {"id": "t"},
            },
        },
        {"id": 5, "result": {}},
        *(events or []),
        {
            "method": "item/completed",
            "params": {
                "item": {
                    "type": "agentMessage",
                    "phase": "final_answer",
                    "text": '{"pairs":[]}',
                }
            },
        },
        {"method": "turn/completed", "params": {"turn": {"status": "completed"}}},
    ]
    process = SimpleNamespace(
        stdin=io.BytesIO(),
        stdout=io.BytesIO(b"".join(json.dumps(m).encode() + b"\n" for m in replies)),
    )
    return codex.Session(process, search)


def test_pinned_protocol(tmp_path, monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "never-use-this")
    monkeypatch.setenv("CODEX_API_KEY", "never-use-this")
    assert "never-use-this" not in codex.environment().values()
    rpc = protocol()
    result, links = rpc.run(tmp_path, "request", ai.Matches, None, [])
    assert result.pairs == [] and not links
    calls = [json.loads(line) for line in rpc.process.stdin.getvalue().splitlines()]
    thread, turn = [c["params"] for c in calls[-2:]]
    assert thread["model"] == turn["model"] == "gpt-6.3-astra"
    assert thread["allowProviderModelFallback"] is False
    assert thread["modelProvider"] == "openai" and turn["effort"] == "max"
    assert thread["ephemeral"] and thread["sandbox"] == "read-only"
    assert turn["outputSchema"]["additionalProperties"] is False


@pytest.mark.parametrize(
    "options,match",
    [
        ({"auth": "apikey"}, "Sign in"),
        ({"model": "other"}, "unavailable"),
        ({"events": [{"method": "model/rerouted", "params": {}}]}, "unavailable"),
        (
            {
                "events": [
                    {
                        "method": "thread/settings/updated",
                        "params": {
                            "threadSettings": {
                                "model": codex.MODEL,
                                "modelProvider": "openai",
                                "effort": "low",
                            }
                        },
                    }
                ]
            },
            "unavailable",
        ),
        (
            {
                "events": [
                    {"method": "account/updated", "params": {"authMode": "apikey"}}
                ]
            },
            "Sign in",
        ),
        (
            {
                "events": [
                    {
                        "method": "error",
                        "params": {"error": "usageLimitExceeded sensitive"},
                    }
                ]
            },
            "usage limit",
        ),
        (
            {
                "events": [
                    {
                        "method": "item/started",
                        "params": {"item": {"type": "commandExecution"}},
                    }
                ]
            },
            "unexpected tool",
        ),
        ({"search": True}, "web search"),
        (
            {
                "events": [
                    {
                        "method": "turn/completed",
                        "params": {"turn": {"status": "completed"}},
                    }
                ]
            },
            "invalid result",
        ),
    ],
)
def test_no_substitution(tmp_path, options, match):
    session = protocol(**options)
    with pytest.raises(codex.CodexError, match=match) as error:
        session.run(tmp_path, "secret sample", ai.Matches, None, [])
    assert "sensitive" not in str(error.value)
    if "auth" in options or "model" in options:
        assert b"secret sample" not in session.process.stdin.getvalue()


def test_multi_face_and_movement(tmp_path):
    from backend import measure as m

    video = tmp_path / "two.mp4"
    m.run(
        [
            "-i",
            ASSETS / "demo.mp4",
            "-filter_complex",
            "[0:v]scale=480:270,split=2[a][b];[a][b]hstack,crop=900:270:x='15+15*sin(4*t)':y=0[v]",
            "-t",
            2,
            "-map",
            "[v]",
            "-c:v",
            "libx264",
            video,
        ]
    )
    results = m.faces(video, m.info(video), lambda p: None)
    assert len(results["tracks"]) >= 2
    for tr in results["tracks"][:2]:
        assert len(tr["rows"]) > 10
        assert any(row[2] > 0.05 for row in tr["rows"])
        assert 1 <= tr["seconds"] <= 2.1
