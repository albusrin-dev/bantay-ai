"""Local time series. All times refer to the normalized playback file."""

import base64
import itertools
import json
import math
import re
import subprocess as sp
from pathlib import Path

import numpy as np

ASSETS = Path(__file__).resolve().parents[1] / "assets"
SAFE_INPUT = [
    "-protocol_whitelist",
    "file,pipe",
    "-format_whitelist",
    "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm",
]
RATE = 16000
POINTS = [
    10,
    109,
    67,
    103,
    54,
    127,
    234,
    132,
    172,
    150,
    176,
    152,
    400,
    379,
    397,
    361,
    454,
    356,
    284,
    332,
    297,
    338,
    70,
    105,
    107,
    336,
    334,
    300,
    33,
    159,
    133,
    145,
    362,
    386,
    263,
    374,
    168,
    6,
    1,
    98,
    327,
    50,
    280,
    205,
    425,
    61,
    37,
    0,
    267,
    291,
    17,
    84,
    314,
    199,
    9,
    151,
    101,
    330,
    117,
    346,
    187,
    411,
    36,
    266,
    83,
    313,
    58,
    288,
]


def run(args):
    return sp.check_output(
        ["ffmpeg", "-nostdin", "-v", "error", "-y", *map(str, args)], stderr=sp.PIPE
    )


def info(path):
    obj = json.loads(
        sp.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                *SAFE_INPUT,
                "-of",
                "json",
                "-show_format",
                "-show_streams",
                str(path),
            ],
            stderr=sp.PIPE,
        )
    )
    v = next(
        (
            s
            for s in obj["streams"]
            if s["codec_type"] == "video" and not s["disposition"].get("attached_pic")
        ),
        None,
    )
    if not v or not v.get("width") or v["width"] * v["height"] > 34000000:
        raise ValueError("Choose a readable video up to 8K.")
    duration = float(v.get("duration") or obj["format"].get("duration", 0))
    a, b = map(int, v["avg_frame_rate"].split("/"))
    if not math.isfinite(duration) or not 0 < duration <= 7200:
        raise ValueError("Video duration must be known and under two hours.")
    return {
        "duration": duration,
        "width": v["width"],
        "height": v["height"],
        "fps": round(a / b, 5) if a * b else 30,
        "hasAudio": any(s["codec_type"] == "audio" for s in obj["streams"]),
    }


def normalize(src, dest):
    meta = info(src)
    run(
        [
            *SAFE_INPUT,
            "-i",
            src,
            "-map",
            "0:V:0",
            "-map",
            "0:a:0?",
            "-map_metadata",
            "-1",
            "-vf",
            "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
            "-r",
            min(meta["fps"], 60),
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            "libx264",
            "-threads",
            "4",
            "-preset",
            "veryfast",
            "-crf",
            "18",
            "-movflags",
            "+faststart",
            "-af",
            "aresample=async=1:first_pts=0",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-t",
            meta["duration"],
            dest,
        ]
    )
    return info(dest)


def audio(path, duration):
    import librosa

    # Ten independent 100 ms windows per second, 32 logarithmic spectrum bands.
    pitches, levels, spectra, wave = [], [], [], []
    edges = np.unique(np.rint(np.geomspace(1, 801, 38)).astype(int))
    for offset in range(0, math.ceil(duration), 60):
        raw = run(
            [
                "-ss",
                offset,
                "-i",
                path,
                "-t",
                60,
                "-vn",
                "-ac",
                1,
                "-ar",
                RATE,
                "-f",
                "f32le",
                "pipe:1",
            ]
        )
        if not raw:
            break
        s = np.frombuffer(raw, np.float32)
        f = np.pad(s, (0, (-len(s)) % 1600)).reshape(-1, 1600)
        rms = np.sqrt(np.mean(f * f, axis=1))
        levels.extend(20 * np.log10(np.maximum(1e-5, rms)))
        wave.extend(np.sqrt(np.mean(f.reshape(-1, 400) ** 2, axis=1)))
        spec = np.abs(np.fft.rfft(f * np.hanning(1600)))
        bands = np.stack(
            [spec[:, i:j].max(axis=1) for i, j in itertools.pairwise(edges)], axis=1
        )
        spectra.extend(
            np.clip(20 * np.log10(bands + 1e-5) + 45, 0, 100).astype(int).tolist()
        )
        freq = librosa.yin(
            f, fmin=65, fmax=450, sr=RATE, frame_length=1600, center=False
        ).flatten()
        ac = librosa.autocorrelate(f, axis=-1, max_size=260)
        clarity = ac[np.arange(len(f)), np.rint(RATE / freq).astype(int)] / (
            ac[:, 0] + 1e-10
        )
        pitches.extend(
            np.where((clarity > 0.32) & (freq >= 65) & (freq <= 450), freq, 0)
        )
    if not levels:
        return {}
    threshold = max(-55, np.percentile(levels, 92) - 28)
    active = np.array(levels) > threshold
    hz = np.where(active, pitches, 0).round().astype(int)
    voiced = hz[hz > 0]
    baseline = float(np.median(voiced[:300])) if len(voiced) else None
    events = []
    for i, j in zip(
        *[
            np.flatnonzero(np.diff(np.r_[True, active, True].astype(int)) == s)
            for s in [-1, 1]
        ]
    ):
        if j - i >= 8 and i > 0 and j < len(active):
            events.append(
                {
                    "t": i / 10,
                    "end": j / 10,
                    "kind": "Pause",
                    "text": f"Low audio level for {(j - i) / 10:.1f} s. This may include silence between speakers.",
                }
            )
    prev = -4
    if baseline:
        for i in range(0, len(hz) - 4, 2):
            pitch = np.median(hz[i : i + 4])
            if i / 10 - prev > 4 and pitch and abs(pitch - baseline) > 0.35 * baseline:
                prev = i / 10
                events.append(
                    {
                        "t": prev,
                        "end": prev + 0.4,
                        "kind": "Pitch",
                        "text": f"Median pitch {pitch:.0f} Hz over 400 ms. Baseline {baseline:.0f} Hz.",
                    }
                )
    return {
        "wave": np.clip(
            np.array(wave) * 95 / max(0.001, np.percentile(wave, 99)), 0, 100
        )
        .round()
        .astype(int)
        .tolist(),
        "db": np.round(np.asarray(levels, dtype=float), 1).tolist(),
        "hz": hz.tolist(),
        "spectrum": spectra,
        "active": active.astype(int).tolist(),
        "activity": round(active.mean() * 100, 1),
        "base": baseline,
        "baseDB": round(float(np.median(np.array(levels)[active][:300])), 1)
        if active.any()
        else None,
        "variation": round(float(np.std(voiced)), 1) if len(voiced) else None,
        "events": events,
    }


def words(segments, duration):
    events = []
    seen = set()
    n = 0
    for row in segments:
        tokens = re.findall(r"[\w’']+", row["text"].lower())
        n += len(tokens)
        if not tokens:
            continue
        if tuple(tokens) in seen or any(
            a == b and a != "twenty" for a, b in itertools.pairwise(tokens)
        ):
            events.append(dict(**row, kind="Repeat"))
        seen.add(tuple(tokens))
        if set(tokens) & {"uh", "um", "umm", "erm", "ah", "uhm", "kuan"}:
            events.append(dict(**row, kind="Filler"))
        if row.get("important"):
            events.append(dict(**row, kind="Quote"))
    return {"wpm": round(60 * n / duration) if segments else None, "events": events}


def faces(path, meta, progress, still=False):
    import cv2
    import mediapipe as mp
    from scipy.spatial import Delaunay

    vis = mp.tasks.vision
    options = vis.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(
            model_asset_buffer=(ASSETS / "face_landmarker.task").read_bytes()
        ),
        running_mode=vis.RunningMode.VIDEO,
        num_faces=5,
        output_face_blendshapes=True,
        min_face_detection_confidence=0.48,
    )
    cap = cv2.VideoCapture(str(path))
    tracks = []
    last = {}
    closed = {}
    edges = []
    frame = 0
    next_t = 0
    try:
        with vis.FaceLandmarker.create_from_options(options) as model:
            while cap.grab():
                t = frame / meta["fps"]
                frame += 1
                if t < next_t - 1e-6:
                    continue
                next_t += 0.1
                ok, img = cap.retrieve()
                if not ok:
                    continue
                h, w = img.shape[:2]
                if w > 900:
                    img = cv2.resize(img, (900, round(900 * h / w)))
                result = model.detect_for_video(
                    mp.Image(
                        image_format=mp.ImageFormat.SRGB,
                        data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB),
                    ),
                    round(t * 1000),
                )
                matched = set()
                for lm, blend in zip(result.face_landmarks, result.face_blendshapes):
                    p = np.array([(z.x * w, z.y * h) for z in lm])
                    span = max(1, np.linalg.norm(p[234] - p[454]))
                    center = p[1]
                    possible = [
                        (np.linalg.norm(center - c) / span, k)
                        for k, (time, c, sz, _) in last.items()
                        if k not in matched and t - time < 1 and 0.55 < sz / span < 1.8
                    ]
                    dist, k = min(possible, default=(2, -1))
                    if dist > 0.75:
                        k = len(tracks)
                        tracks.append({"rows": [], "blinks": [], "start": round(t, 3)})
                    matched.add(k)
                    pts = p[POINTS]
                    if not edges:
                        edges = sorted(
                            {
                                tuple(sorted((int(a), int(b))))
                                for face in Delaunay(pts).simplices
                                for a, b in zip(face, np.roll(face, 1))
                            }
                        )
                    shape = {s.category_name: s.score for s in blend}
                    prev = last.get(k, (t, center, span, pts))

                    def rel(i, j, points=p, width=span):
                        return np.linalg.norm(points[i] - points[j]) / width * 100

                    blink = (shape["eyeBlinkLeft"] + shape["eyeBlinkRight"]) / 2
                    if blink > 0.45:
                        closed.setdefault(k, t)
                    elif blink < 0.26 and k in closed:
                        start = closed.pop(k)
                        if 0.045 < t - start < 0.65:
                            tracks[k]["blinks"].append(round(start, 2))
                    # Screen-relative motion, roll, brow gap, lip opening, jaw coefficient, mean point motion, iris offset.
                    vals = [
                        dist * 100 if dist <= 0.75 else 0,
                        math.degrees(math.atan2(*(p[263] - p[33])[::-1])),
                        (rel(105, 159) + rel(334, 386)) / 2,
                        rel(13, 14),
                        100 * shape["jawOpen"],
                        100 * np.linalg.norm(pts - prev[3], axis=1).mean() / span,
                        50
                        * sum(
                            (p[c, 0] - p[a, 0]) / max(1, p[b, 0] - p[a, 0]) - 0.5
                            for a, b, c in [(33, 133, 468), (362, 263, 473)]
                        ),
                    ]
                    packed = base64.b64encode(
                        np.clip(pts / [w, h] * 65535, 0, 65535).astype("<u2").tobytes()
                    ).decode()
                    tracks[k]["rows"].append(
                        [round(t, 3), packed, *[round(float(v), 2) for v in vals]]
                    )
                    last[k] = (t, center, span, pts)
                if still:
                    break
                if round(t * 10) % 50 == 0:
                    progress(min(99, int(100 * t / meta["duration"])))
    finally:
        cap.release()
    good = sorted(
        [s for s in tracks if len(s["rows"]) >= min(3, frame)],
        key=lambda a: -len(a["rows"]),
    )
    for track in good:
        rows = track["rows"]
        elapsed = 0
        base = []
        for k, row in enumerate(rows):
            if elapsed >= 30:
                break
            base.append(row[2:])
            elapsed += min(0.2, rows[k + 1][0] - row[0]) if k < len(rows) - 1 else 0.1
        track.update(
            base=np.round(np.median(base, axis=0), 2).tolist(),
            seconds=round(elapsed, 2),
            rate=round(
                len(track["blinks"]) * 60 / (len(rows) / min(10, meta["fps"])), 1
            )
            if not still
            else None,
        )
    return {"tracks": good, "edges": edges, "still": still}
