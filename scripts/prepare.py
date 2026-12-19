import json

from backend.measure import ASSETS, audio, faces, info, words

for key in ("demo", "prior"):
    source = ASSETS / f"{key}.mp4"
    d = json.loads((ASSETS / f"{key}.json").read_text())
    d.update(info(source))
    d.update(
        audio=audio(source, d["duration"]),
        speech=words(d["segments"], d["duration"]),
        **faces(source, d, print, still=True),
    )
    d.update(
        status="Ready", start=d["segments"][5]["t"] + 0.8 if key == "demo" else 0.35
    )
    (ASSETS / f"{key}.ready.json").write_text(
        json.dumps(d, separators=(",", ":"), allow_nan=False)
    )
    print(key, d["duration"], len(d["tracks"]), d["audio"]["base"])
