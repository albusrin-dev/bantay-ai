import base64
import bisect
import os
import subprocess as sp
import textwrap
from datetime import datetime
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit
from xml.sax.saxutils import escape, quoteattr

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Flowable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
)

DISCLAIMER = "AI-assisted analysis. Behavioral observations cannot establish deception. Evidence assessments should be independently verified."
PALETTE = {
    "Supported": "#38e4a6",
    "Contradicted": "#ff6278",
    "Misleading": "#ff983f",
    "Unverified": "#f7d358",
    "Opinion": "#afbdce",
}
FONT = Path(os.getenv("BANTAY_FONT", "C:/Windows/Fonts/arial.ttf"))
if not FONT.exists():
    FONT = Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
BOLD = FONT.with_name(
    "arialbd.ttf" if FONT.name == "arial.ttf" else "DejaVuSans-Bold.ttf"
)
if not BOLD.exists():
    BOLD = FONT
pdfmetrics.registerFont(TTFont("Body", str(FONT)))
pdfmetrics.registerFont(TTFont("Heavy", str(BOLD)))


def stamp(t):
    return f"{int(t // 60):02d}:{int(t % 60):02d}"


def track_at(d, index):
    return d["tracks"][index] if 0 <= index < len(d["tracks"]) else None


class Chart(Flowable):
    def __init__(self, series):
        super().__init__()
        self.series = series
        self.width = 475
        self.height = 72

    def draw(self):
        c = self.canv
        c.setFillColor(colors.HexColor("#edf6fa"))
        c.rect(0, 0, 475, 72, fill=1, stroke=0)
        vals = np.asarray(self.series)
        data = [max(x) for x in np.array_split(vals, min(475, len(vals)))]
        peak = max(1, max(data))
        c.setStrokeColor(colors.HexColor("#017892"))
        for i, y in enumerate(data):
            x = 475 * i / len(data)
            c.line(x, 5, x, 5 + 62 * y / peak)
        c.setFillColor(colors.HexColor("#183548"))
        c.setFont("Body", 8)
        c.drawRightString(470, 60, str(peak))


def report(d, index):
    out = BytesIO()
    doc = SimpleDocTemplate(
        out,
        pagesize=A4,
        topMargin=72,
        bottomMargin=65,
        leftMargin=52,
        rightMargin=52,
        title="BANTAY AI | Investigation report",
    )

    def frame(c, doc):
        c.saveState()
        c.setFillColor(colors.HexColor("#091828"))
        c.rect(0, 800, 596, 42, fill=1, stroke=0)
        c.setFillColor(colors.HexColor("#51e6ff"))
        c.setFont("Heavy", 12)
        c.drawString(56, 815, "BANTAY AI     /     INVESTIGATION REPORT")
        c.setFillColor(colors.white)
        c.setFont("Body", 9)
        c.drawRightString(
            540, 815, "FICTIONAL DEMO" if d.get("demo") else "EVIDENCE REVIEW"
        )
        c.setFillColor(colors.HexColor("#526272"))
        c.drawString(56, 33, "Every Statement. Every Evidence. Every Truth.")
        c.drawRightString(540, 33, f"{datetime.now():%d %b %Y}    /    {doc.page}")
        c.restoreState()

    story = []

    def para(s, size=10, bold=False, color="#213447", keep=False):
        p = Paragraph(
            escape(str(s)),
            ParagraphStyle(
                "row",
                fontName="Heavy" if bold else "Body",
                fontSize=size,
                leading=size * 1.4,
                textColor=colors.HexColor(color),
                spaceAfter=6,
                keepWithNext=keep,
            ),
        )
        story.append(p)

    def section(s):
        story.append(Spacer(1, 9))
        para(s, 15, True, "#00788b", True)

    para(d["name"], 23, True)
    para(
        f"Recording date   {d['date'] or 'Unknown'}     /     {stamp(d['duration'])}     /     {d['width']} × {d['height']}     /     {d['fps']:.2f} fps"
    )
    if d.get("analyzed"):
        para(f"Analysis date   {d['analyzed']}")
    para(
        f"Report generated {datetime.now():%Y-%m-%d %H:%M}   •   {d.get('model', 'Local workstation')}   •   {d.get('transcriber', 'Narrated still' if d.get('demo') else 'Local media')}"
    )
    if d.get("demo"):
        para(
            "Fictional tutorial. The portrait, narrated statements and exercise records are illustrative only.",
            10,
            True,
            "#995915",
        )
    section("Executive summary")
    claims = d["claims"]
    facts = [c for c in claims if c["status"] != "Opinion"]
    if facts:
        para(
            f"{len(facts)} factual claims. {sum(bool(c['sources']) for c in facts)} have linked evidence. {len(d['comparisons'])} potential conflicts flagged for review."
        )
        para(
            "     /     ".join(
                f"{k}  {sum(c['status'] == k for c in claims)}" for k in PALETTE
            ),
            10,
            True,
        )
    else:
        para(
            "No factual assessments available. Missing results do not establish accuracy."
        )
    if d.get("error"):
        para(d["error"])
    para(DISCLAIMER)
    section("Behavioral observations")
    a = d["audio"]
    tr = track_at(d, index)
    if a:
        para(
            f"Estimated audio activity {a['activity']}%   /   Baseline pitch {a['base'] or 'N/A'} Hz   /   Pitch deviation {a['variation'] if a['variation'] is not None else 'N/A'} Hz"
        )
        para(
            f"Speech rate {d['speech'].get('wpm') or 'N/A'} wpm   /   {sum(x['kind'] == 'Pause' for x in a['events'])} low-level pauses   /   {len(d['speech']['events'])} transcript markers"
        )
        for label, key in [
            ("Audio level · relative amplitude", "wave"),
            ("Pitch · Hz, zero means unvoiced", "hz"),
        ]:
            para(label + "     00:00 – " + stamp(d["duration"]), 9, True, keep=True)
            story.extend([Chart(a[key]), Spacer(1, 6)])
    else:
        para("No audio measurements available.")
    if d.get("still"):
        para("Narrated still. No movement or blink rates inferred.")
    elif tr:
        para(
            f"Subject {index + 1}   /   {len(tr['blinks'])} estimated blinks   /   {tr['rate']} per tracked minute. Baseline from {tr['seconds']} s of track samples."
        )
        para(
            "Median baseline   •   "
            + "   /   ".join(
                f"{k} {v}"
                for k, v in zip(
                    [
                        "Head %",
                        "Roll °",
                        "Brow %",
                        "Lip %",
                        "Jaw coefficient ×100",
                        "Points %",
                        "Iris %",
                    ],
                    tr["base"],
                )
            )
        )
    else:
        para("No usable face track.")
    story.append(PageBreak())
    section("Claims and evidence")
    if not claims:
        para("No claims reviewed.")
    for c in claims:
        para(
            f"{stamp(c['t'])}    {c['status'].upper()}     /     {c['speaker']}",
            10,
            True,
            "#00788b",
            True,
        )
        para("“" + c["text"] + "”", 12, True, keep=True)
        para(c["reason"])
        para("Context • " + c["context"] + "    Limits • " + c["limits"], 9)
        for s in c["sources"]:
            link = (
                s["url"]
                if not s["url"].startswith("/")
                else "http://127.0.0.1:3000" + s["url"]
            )
            story.append(
                Paragraph(
                    f'<a href={quoteattr(link)} color="#026d98"><u>{escape(s["title"] + " · " + s["date"])}</u></a>',
                    ParagraphStyle(
                        "url", fontName="Body", fontSize=10, leading=14, spaceAfter=5
                    ),
                )
            )
            para(s["evidence"], 9)
        story.append(Spacer(1, 10))
    section("Then vs Now")
    if not d["comparisons"]:
        para("No comparison findings on file.")
    for pair in d["comparisons"]:
        para(
            f"{pair['name']}   /   {pair['date'] or 'Undated'}   /   {stamp(pair['left']['t'])}   “{pair['left']['text']}”"
        )
        para(f"Current   /   {stamp(pair['right']['t'])}   “{pair['right']['text']}”")
        para(pair["reason"], 10, True)
    section("Full transcript")
    if not d["segments"]:
        para("Transcript unavailable.")
    for s in d["segments"]:
        para(f"{stamp(s['t'])}   {s['speaker']}    {s['text']}")
        if s.get("translation") and s["translation"] != s["text"]:
            para(s["translation"], 9)
    section("Methodology and limitations")
    para(
        "MediaPipe samples facial geometry at up to 10 Hz. Movement uses face width, iris offset uses eye width. Camera motion, track switches, occlusion and perspective can affect estimates. Pitch uses YIN on 100 ms windows. Level-based activity can include noise and music. Baselines use the first 30 usable seconds or less. Charts show maxima within time bins. Word counts use transcript text. Review speaker labels and times."
    )
    para(
        "Claims are compared with cited passages when available. Missing or truncated records, edited subtitles and changes in definitions can alter conclusions. An incorrect claim does not establish intent or guilt. "
        + DISCLAIMER
    )
    doc.build(story, onFirstPage=frame, onLaterPages=frame)
    return out.getvalue()


@lru_cache(24)
def font(size, bold=True):
    return ImageFont.truetype(str(BOLD if bold else FONT), size)


def render(d, path, dest, o, progress):
    w, h = {"portrait": (1080, 1920), "square": (1080, 1080), "wide": (1920, 1080)}[
        o.layout
    ]
    tall = h > w
    fps = d["fps"]
    length = o.end - o.start
    tr = track_at(d, o.track) if o.mesh else None
    times = [s[0] for s in tr["rows"]] if tr else []
    wave = d["audio"].get("wave", [])
    area = 840 if tall else h - 350
    ratio = min(w / d["width"], area / d["height"])
    vw, vh = round(d["width"] * ratio), round(d["height"] * ratio)
    x = (w - vw) // 2
    y = (218 if tall else 100) + (area - vh) // 2
    args = [
        "ffmpeg",
        "-nostdin",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{w}x{h}",
        "-r",
        str(fps),
        "-i",
        "pipe:0",
        "-ss",
        str(o.start),
        "-i",
        str(path),
        "-t",
        str(length),
        "-map",
        "0:v",
        "-map",
        "1:a:0?",
        "-c:v",
        "libx264",
        "-threads",
        "4",
        "-crf",
        "18",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        str(dest),
    ]
    read = sp.Popen(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-ss",
            str(o.start),
            "-i",
            str(path),
            "-t",
            str(length),
            "-an",
            "-vf",
            f"scale={vw}:{vh}",
            "-pix_fmt",
            "rgb24",
            "-f",
            "rawvideo",
            "pipe:1",
        ],
        stdout=sp.PIPE,
    )
    writer = sp.Popen(args, stdin=sp.PIPE)
    cyan = "#41e2ff"
    try:
        i = 0
        while raw := read.stdout.read(vw * vh * 3):
            t = o.start + i / fps
            im = Image.new("RGB", (w, h), "#080e16")
            im.paste(Image.frombytes("RGB", (vw, vh), raw), (x, y))
            draw = ImageDraw.Draw(im, "RGBA")

            def label(
                px, py, s, size, color="white", bold=True, anchor="la", draw=draw
            ):
                draw.text((px, py), s, font=font(size, bold), fill=color, anchor=anchor)

            label(44, 44, "BANTAY AI", 38, cyan)
            label(
                w - 44,
                50,
                "AI-ASSISTED ANALYSIS"
                + ("  /  FICTIONAL DEMO" if d.get("demo") else ""),
                24,
                "#c0cddd",
                anchor="ra",
            )
            if tall:
                draw.line((44, 118, w - 44, 118), "#263445", 2)
                label(
                    44, 152, textwrap.shorten(d["name"], width=35, placeholder="…"), 44
                )
                label(w - 44, 159, stamp(t), 34, cyan, anchor="ra")
                if o.brand:
                    label(44, 220, o.brand, 25, "#b8cbdf")
            else:
                label(w - 38, 106, stamp(t), 24, "#eeeeee", anchor="ra")
                if o.brand:
                    label(38, 106, o.brand, 24)
            draw.rectangle((0, y + vh, w, y + vh + 4), fill="#263445")
            draw.rectangle(
                (0, y + vh, w * min(1, (t - o.start) / length), y + vh + 4), fill=cyan
            )
            k = bisect.bisect_right(times, t) - 1
            if k >= 0 and (d.get("still") or t - times[k] < 0.21):
                pts = np.frombuffer(base64.b64decode(tr["rows"][k][1]), "<u2").reshape(
                    -1, 2
                ) / 65535 * [vw, vh] + [x, y]
                for a, b in d["edges"]:
                    draw.line([tuple(pts[a]), tuple(pts[b])], (60, 230, 255, 94), 2)
                for a, b in pts:
                    draw.ellipse((a - 2, b - 2, a + 2, b + 2), fill=cyan)
            bottom = y + vh + 30 if tall else h - 244
            if wave:
                for j in range(151):
                    idx = int(t * 40) + j - 75
                    height = wave[idx] * 0.21 if 0 <= idx < len(wave) else 0
                    px = 40 + j * (w - 80) / 150
                    draw.line(
                        (px, bottom + 23 - height, px, bottom + 24 + height),
                        cyan if j <= 75 else "#415877",
                        4,
                    )
            s = next((s for s in d["segments"] if s["t"] <= t < s["end"]), None)
            if s:
                size = 43 if tall else 30
                lines = []
                for word in textwrap.wrap(
                    s["text"],
                    width=max(2, int((w - 100) / (size * 0.94))),
                    break_on_hyphens=False,
                ):
                    for piece in word.split():
                        if (
                            lines
                            and draw.textlength(
                                lines[-1] + " " + piece, font=font(size)
                            )
                            <= w - 110
                        ):
                            lines[-1] += " " + piece
                        else:
                            lines.append(piece)
                count = 4 if tall else 3
                block = (
                    int(
                        (t - s["t"])
                        / (s["end"] - s["t"])
                        * ((len(lines) + count - 1) // count)
                    )
                    * count
                )
                for j, line in enumerate(lines[block : block + count]):
                    label(
                        w / 2,
                        bottom + (78 if tall else 48) + j * (size + 6),
                        line,
                        size,
                        anchor="ma",
                    )
            matches = [c for c in d["claims"] if c["t"] <= t < c["end"]]
            c = matches[0] if len(matches) == 1 else None
            card = 1440 if tall else h - 90
            if tall:
                draw.rounded_rectangle(
                    (42, card - 33, w - 42, 1786),
                    radius=24,
                    fill="#111f2c",
                    outline="#293e51",
                    width=2,
                )
                label(
                    78,
                    1818,
                    "Review sources independently. Behavior cannot establish deception.",
                    26,
                    "#91a6bc",
                    False,
                )
            inset = 78 if tall else 38
            if c:
                label(
                    inset,
                    card,
                    c["status"].upper(),
                    36 if tall else 27,
                    PALETTE[c["status"]],
                )
                if tall:
                    for j, line in enumerate(
                        textwrap.wrap(
                            textwrap.shorten(c["reason"], width=143, placeholder="…"),
                            48,
                        )[:4]
                    ):
                        label(inset, card + 65 + j * 41, line, 31, "#e1edf8", False)
                if c["sources"]:
                    ref = c["sources"][0]
                    domain = urlsplit(ref["url"]).hostname
                    label(
                        inset,
                        card + (262 if tall else 40),
                        textwrap.shorten(
                            (domain or "Demo") + " / " + ref["title"],
                            width=57 if tall else w // 16,
                            placeholder="…",
                        ),
                        26 if tall else 22,
                        "#abbfd5",
                        False,
                    )
            elif tall or matches:
                label(
                    inset,
                    card,
                    "MULTIPLE CLAIMS" if matches else "AUDIO ACTIVITY",
                    28,
                    cyan,
                )
                if tall:
                    hz = d["audio"].get("hz", [])
                    pitch = hz[int(t * 10)] if int(t * 10) < len(hz) else None
                    label(
                        inset,
                        card + 90,
                        "See report for individual assessments."
                        if matches
                        else (
                            f"Pitch   {pitch} Hz"
                            if pitch
                            else "No voiced pitch detected"
                        ),
                        35,
                    )
                    label(
                        inset,
                        card + 230,
                        "No single evidence verdict for this interval.",
                        28,
                        "#abbfd5",
                        False,
                    )
            if any(p["right"]["t"] <= t < p["right"]["end"] for p in d["comparisons"]):
                label(
                    w - inset,
                    card,
                    "THEN VS NOW  /  REVIEW",
                    24,
                    "#d2acff",
                    anchor="ra",
                )
            writer.stdin.write(im.tobytes())
            i += 1
            if i % 8 == 0:
                progress(min(99, round(100 * i / (length * fps))))
    finally:
        read.stdout.close()
        writer.stdin.close()
        read.wait()
        writer.wait()
    if not i or read.returncode or writer.returncode:
        raise RuntimeError("FFmpeg render failed")
