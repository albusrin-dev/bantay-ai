"""Build only the clearly marked offline tutorial. Never used on submitted media."""

import json
import subprocess as sp
import wave
from pathlib import Path

# The following are original fictional exercise cards, not claims about public records.
records = [
    (
        "School Repairs Fund • 2025 Appropriations",
        "March 3, 2025",
        "Approved amount for public school repairs in 2025: 2.4 billion pesos. Prior year appropriation: 2 billion pesos.",
    ),
    (
        "Project Register • First Quarter",
        "April 4, 2025",
        "Twelve districts registered. Eighteen projects started construction in March. Eighty sites completed feasibility reviews. No construction starts before March.",
    ),
    (
        "Program Timeline • Committee Minutes",
        "January 20, 2025",
        "Pilot opened in 2023. Two districts joined in 2023 and ten in 2024. First site visits in January 2024.",
    ),
    (
        "Quarterly Disbursement Statement",
        "July 1, 2025",
        "As of June 30, releases totaled 1.2 billion pesos, of which contractors had been paid 900 million pesos.",
    ),
    (
        "June Site Inspection Log",
        "July 2, 2025",
        "Inspected sites: 48. Certified as fully repaired: 32. Inspected districts: 9 of 12.",
    ),
    (
        "Procurement Calendar",
        "May 30, 2025",
        "Tender notices issued in May. Second round of bidding scheduled for September.",
    ),
    (
        "Classroom Inventory • June",
        "July 3, 2025",
        "In the sample of 48 sites, 120 classrooms reopened in June, including 40 temporary learning spaces.",
    ),
]
lines = [
    (
        "The school repair program began as a pilot in twenty twenty-three.",
        "Supported",
        2,
        "The committee minutes date the pilot to 2023.",
    ),
    (
        "This year, we are working across twelve districts.",
        "Supported",
        1,
        "All twelve districts appear in the project register.",
    ),
    (
        "We started construction at eighteen sites in January.",
        "Contradicted",
        1,
        "The register places all eighteen starts in March and records no earlier work.",
    ),
    (
        "We have completed reviews at eighty sites.",
        "Supported",
        1,
        "Eighty sites passed the feasibility review stage.",
    ),
    (
        "Every district has already had a site inspection.",
        "Contradicted",
        4,
        "Inspectors visited nine of twelve districts by the June cutoff.",
    ),
    (
        "We allocated 2.4 billion pesos for public school repairs this year.",
        "Supported",
        0,
        "The 2025 appropriations record confirms a ₱2.4 billion allocation for public school repairs.",
    ),
    (
        "This represents a twenty percent increase over last year's allocation.",
        "Supported",
        0,
        "The increase from 2 billion to 2.4 billion is 20% of the earlier allocation.",
    ),
    (
        "By June, we had put half of that funding to work.",
        "Misleading",
        3,
        "Half the funds were released, but contractor payments totaled only 900 million pesos.",
    ),
    (
        "We published the tender notices in May.",
        "Supported",
        5,
        "The procurement calendar records notices issued during May.",
    ),
    (
        "The repairs created over a thousand local jobs.",
        "Unverified",
        None,
        "The exercise materials contain no employment figures.",
    ),
    (
        "We reopened a hundred and twenty permanent classrooms in June.",
        "Misleading",
        6,
        "The total includes forty temporary learning spaces.",
    ),
    (
        "The second round of bidding is scheduled for September.",
        "Supported",
        5,
        "The calendar lists September as the planned date, not a completed milestone.",
    ),
]
prior = [
    (
        "We plan to begin construction in March, after the reviews are complete.",
        None,
        None,
        None,
    )
]
Path("tmp").mkdir(exist_ok=True)
Path("public/records").mkdir(exist_ok=True)
for i, (title, date, body) in enumerate(records):
    Path(f"public/records/{i}.txt").write_text(
        f"FICTIONAL TRAINING RECORD • BANTAY AI DEMO ONLY\n\n{title}\n{date}\n\n{body}\n\nThis exercise concerns a fictional program. It is not a government document.",
        encoding="utf8",
    )
Path("tmp/lines.txt").write_text(
    "\n".join(x[0] for x in lines + prior), encoding="utf8"
)
sp.run(
    ["powershell.exe", "-NoProfile", "-File", "scripts/voice.ps1", "tmp/lines.txt"],
    check=True,
)
for key, src in [("demo", lines), ("prior", prior)]:
    segs, claims = [], []
    with wave.open("tmp/audio.wav", "wb") as out:
        for i, (text, status, ref, reason) in enumerate(src):
            with wave.open(f"tmp/voice{i if key == 'demo' else len(lines)}.wav") as w:
                if not i:
                    out.setparams(w.getparams())
                    rate = w.getframerate()
                    out.writeframes(bytes(int(0.35 * rate) * 2))
                t = out.tell() / rate
                out.writeframes(w.readframes(w.getnframes()))
                end = out.tell() / rate
                segs.append({"t": t, "end": end, "speaker": "Speaker 01", "text": text})
                if status:
                    sources = []
                    if ref is not None:
                        title, date, body = records[ref]
                        sources = [
                            {
                                "title": title,
                                "date": date,
                                "url": f"/records/{ref}.txt",
                                "evidence": body,
                            }
                        ]
                    claims.append(
                        dict(
                            **segs[-1],
                            status=status,
                            sources=sources,
                            reason=reason,
                            context="Allocation is distinct from actual spending."
                            if ref == 0
                            else "Applies only to the sample program and stated reporting period.",
                            limits="Fictional records for demonstration only.",
                        )
                    )
                out.writeframes(bytes(int((1.9 if i in [2, 7] else 0.75) * rate) * 2))
    sp.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-loop",
            "1",
            "-framerate",
            "24",
            "-i",
            "assets/speaker.png",
            "-i",
            "tmp/audio.wav",
            "-vf",
            "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080",
            "-pix_fmt",
            "yuv420p",
            "-c:v",
            "libx264",
            "-tune",
            "stillimage",
            "-preset",
            "veryfast",
            "-threads",
            "4",
            "-crf",
            "18",
            "-c:a",
            "aac",
            "-shortest",
            f"assets/{key}.mp4",
        ],
        check=True,
    )
    data = {
        "id": key,
        "demo": True,
        "segments": segs,
        "claims": claims,
        "comparisons": [],
        "name": "Senate Budget Hearing"
        if key == "demo"
        else "Budget Committee Briefing",
        "date": "2025-07-15" if key == "demo" else "2025-01-22",
    }
    if key == "demo":
        data["comparisons"] = [
            {
                "previous": "prior",
                "left": {"t": 0.35, "end": 999, "text": prior[0][0]},
                "right": segs[2],
                "reason": "January was reported as the actual start despite an earlier March plan. Plans can change. The sample register also lists March, so check whether the speaker means preliminary work.",
                "name": "Budget Committee Briefing",
                "date": "2025-01-22",
            }
        ]
    else:
        main = json.loads(Path("assets/demo.json").read_text(encoding="utf8"))
        main["comparisons"][0]["left"] = segs[0]
        Path("assets/demo.json").write_text(json.dumps(main))
    Path(f"assets/{key}.json").write_text(json.dumps(data))
