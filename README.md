# BANTAY AI

**Every Statement. Every Evidence. Every Truth.**

A local Windows workstation for reviewing recorded speeches, interviews, hearings and debates. The application opens on a fictional hearing so the player, linked records, comparison and exports can be tried without signing in.

> AI-assisted analysis. Behavioral observations cannot establish deception. Evidence assessments should be independently verified.

## Start on Windows

Double-click **Start BANTAY AI.cmd**. Leave its terminal open while working. The script starts FastAPI at `127.0.0.1:8741` and opens [the dashboard](http://127.0.0.1:3000). Press Ctrl+C in that terminal to stop the services. A second launch reopens an existing healthy instance. The first run on a fresh machine installs packages and compiles Next.js, which can take several minutes.

On a fresh 64-bit Windows computer, install [Node.js with npm](https://nodejs.org/), [uv](https://docs.astral.sh/uv/getting-started/installation/) and [FFmpeg with ffprobe](https://ffmpeg.org/download.html) on PATH. Use a recent Node release, preferably Node 24 or 26. uv provisions Python 3.11. FFmpeg needs H.264 encoding with libx264, AAC and VP9 decoding. Tests that generate WebM also use libvpx-vp9. The report and renderer use Arial on Windows. The sources, model, demo files and required configuration template are included. All local features work without a paid account.

### Manual install and development

Run these commands in PowerShell from the project directory.

```powershell
uv venv --python 3.11
uv pip install -r requirements.txt
npm.cmd ci
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8741
```

In another terminal, run `npm.cmd run dev -- --webpack`. For optimized local serving run `npm.cmd run build` followed by `npm.cmd run start`. Keep both services on their default ports. The launcher rebuilds when app sources or lockfiles are newer than the build.

### Connect GPT-6.3 Astra through Codex

1. Sign in to Codex with **ChatGPT** using the Windows account that starts BANTAY AI. Choose the workspace with the subscription you want to use. An existing sign-in works automatically. If needed, install the [Codex CLI](https://developers.openai.com/codex/cli/) and run `codex login`. The app finds `codex.exe` on PATH or in the Windows Codex package. For a custom location, copy `.env.example` to `.env`, set the optional absolute path and restart.
2. Open **Settings**. **Signed in** reflects the local Codex login. **Test Astra connection** sends a short structured prompt to verify live access without uploading media. The result is for that point in time. Testing consumes some plan usage.
3. In **Upload video**, check **Transcribe and check claims with GPT-6.3 Astra**. Leave it unchecked for local playback and measurements. For an existing recording, choose **Transcript → Run AI analysis**. An existing transcript takes the place of audio transcription. **Then vs Now → Compare with Astra** sends both transcripts. The local number comparison runs only when explicitly selected.
4. Codex uses your current workspace plan, permissions and limits. No OpenAI Platform key is required or accepted. BANTAY AI does not buy credits, change billing, or read your credential file. Check your workspace’s usage and billing settings before long hearings. Controls such as an existing workspace credit pool or a promotional subscription renewal are managed separately. Start with a brief excerpt. Searches and checks for many claims can use substantial time and allowance.
5. If Codex reports a limit, model change, unavailable Astra, invalid response or missing permission, the app stops that operation. **Resume analysis** retries from the last completed audio block or claim after access returns. A failed comparison can be started again. Correcting the transcript deliberately clears saved analysis progress. Keep the launcher running until work finishes.

The server uses the [Codex app-server protocol](https://developers.openai.com/codex/app-server) over private standard input and output with [ChatGPT sign-in](https://developers.openai.com/codex/auth). It requests only `gpt-6.3-astra` from the OpenAI provider with `max` reasoning. It checks the account and model catalog, disables provider model fallback and rejects reported model changes. Each step uses a separate ephemeral read-only Codex thread. This integration was tested against Codex CLI 0.178.0-alpha.5. Local audio input and some protocol settings use the experimental interface and may change. A CLI without the required capabilities will stop the request. Never paste tokens into this app or share the local session.

For transcription, FFmpeg extracts mono audio in blocks of up to one minute and samples a frame roughly every 20 seconds for context. Audio, sampled frames, transcript text and source material are sent to OpenAI through Codex as needed. Web searches can include public statements and the server contacts source websites directly. Face and voice measurements stay separate from claim checking. Automatic language detection, English and Tagalog hints are available. Check code switching, names, quantities and approximate cue times. Speaker labels are local to each block. Correct the text or import timed subtitles before relying on quotes. Live access to the same model does not establish accuracy parity with a different application, API configuration or video demonstration.

## Using the workspace

1. Select **Upload video** or drop one or more files anywhere on the dashboard. MP4, MOV and WebM up to 2 GB and two hours each are supported. Supply different recording dates in separate uploads. The library retains previously opened recordings. FFmpeg normalizes to H.264 MP4 at up to 1920 pixels on the long edge and up to 60 fps. Frame stepping is relative to this playback copy. Keep originals separately for archival review.
2. Select **Subject** to change the tracked face. Tracks are sorted by observed time. If absent at the playhead, selection jumps to the track start. **Overlays** controls landmarks, the animated scan, opacity and captions. The player includes speed, mute, frame stepping, a five-second slow replay, fullscreen and seek. With focus on the player, use Space or the arrow keys. The scan line is decorative.
3. Review the event timeline, toggle categories in **Filters**, click markers and use **Observations** to replay events. Click the overview ring, a verdict row or the source count to inspect the records. Coverage means the share of factual claims with at least one linked passage. Opinions are excluded. The signal charts are separate and never feed a factual verdict.
4. Under **Transcript**, import SRT or WebVTT, add a segment at the playhead or edit the text, speaker and times in seconds. A cue like `Maria: Text` sets its speaker. Saving replaces the transcript and invalidates dependent comparisons, translations and verdicts. Search by text or speaker and select any cue to seek. The tutorial is read-only.
5. For **Then vs Now**, open the newer recording and select an earlier transcribed one involving the same speaker. Local matching checks for changed digits in otherwise matching wording. It does not understand paraphrases or spelled-out numbers. AI comparison also considers dates, policy positions, promises, definitions and context. Open Then vs Now again after processing to review results. Replay either side individually or play from the two statement starts together. Choose which audio to hear. Verify that both statements are by the same person.
6. **Export → Video clip** uses start/end seconds, branding and a selected face track. Review statements and evidence, confirm the clip preserves context and keep the dialog open until the MP4 download is ready. The server enforces the review flag for assessments and comparisons. Layouts are 1080 × 1920, 1920 × 1080 and 1080 × 1080. The renderer keeps continuous original timing and audio from the playback copy. Subtitles, waveform, markers and source references depend on the available data. Concurrent claims use a multiple-claim notice. **Reports** and **Export → PDF report** include full transcripts, linked sources, observations and methods.
7. The demonstration uses a fictional portrait, computer narration and seven fictional exercise documents in `public/records`. Their links resolve locally while the dashboard runs. It is a narrated still, with a measured face mesh and real audio measurements. Movement statistics are intentionally unavailable for the still. Its example findings are isolated from all uploads. The original image and its prompt are in `assets/speaker.png` and `assets/portrait-prompt.txt`. The narration uses Windows Microsoft David Desktop. Optional rebuild commands are `.venv\Scripts\python -m scripts.demo` then `.venv\Scripts\python -m scripts.prepare` from the root. Rebuilds replace only the bundled exercise assets.

## Measurement and evidence limits

- MediaPipe Face Landmarker and OpenCV sample up to five visible faces at up to 10 Hz. Face association uses relative size and position. It does not identify people or bind a speaker label to a face. Occlusion, motion, cuts and crossings can split or switch tracks. Short blinks can be missed. The face width normalizes nose displacement, brow height, lip opening and mean landmark displacement. Roll is in degrees. Jaw opening is a blendshape coefficient scaled to 100. Horizontal iris offset uses eye width and is a rough gaze proxy.
- Librosa YIN estimates pitch at 65–450 Hz in 100 ms windows with an autocorrelation gate. Volume is RMS dBFS. The waveform samples 40 windows per second. The spectrum uses FFT bands. Activity derives from relative audio level, so music and background sound can count. Pauses are internal low-level intervals of at least 0.8 seconds. Pitch markers require a large sustained deviation. Baselines use up to the first 30 usable seconds of each track or voiced/active signal. Speech rate counts transcript words per recording minute. Repeated words, identical segments and a short multilingual filler list are review cues. They cannot establish a person's mental state.
- The model must extract exact substrings from the original text. It searches selected Philippine government, legislation, journalism and fact-checking domains. The server restricts HTTPS domains and redirects, fetches only links that were returned by the actual Codex search and selected for the claim, checks literal excerpts against normalized HTML or PDF text, and retains dates only when found. Unsupported or incomplete matches are downgraded to unverified. A missing date is explicitly labeled. Retrieval is limited to four documents per claim, 8 MB per document, the first 30 PDF pages and 30,000 text characters. Blocked sites, scripts, scanned pages and incomplete evidence can cause omissions. A matching passage cannot by itself prove relevance or truth. Check primary records yourself. Uploaded media, subtitles and retrieved content are untrusted data. Model instructions explicitly reject embedded instructions.
- This is a single-user loopback app. Files in `data/` include local video copies, rendered clips and a SQLite database with transcripts, measurements and results. Treat them as sensitive. The upload staging file is removed after processing. No automatic retention schedule is set. Use `BANTAY_DATA` to choose a private storage directory. Two workers process local jobs. Jobs do not resume after shutdown. Long recordings can use significant memory and disk. Use only recordings you are permitted to process.

## Verification and deployment

```powershell
.\.venv\Scripts\python.exe -m pytest -q tests
npm.cmd run build
npx.cmd playwright install chromium
# With the app running on the default ports
npm.cmd test
node scripts/inspect.mjs
```

The Codex tests use simulated protocol messages and synthetic media. They cover sign-in, model enforcement, interruptions, source matching and resumption without consuming the plan. Use the Settings test for a live check. Browser tests generate a small demo export. Set `BANTAY_TEST_UPLOAD=1` only with an isolated test library to include upload, edits and subtitle import without submitting any AI requests. Screenshots and test downloads go to `tmp/`. The optional demo rebuild requires Windows speech synthesis.

For a public demonstration, present the locally running dashboard. Do not expose the API to the internet as configured. A hosted version would need authentication, per-user authorization, HTTPS, persistent job workers, media isolation, rate and cost limits, storage retention controls and an appropriate privacy review. The current build uses SQLite. No hosted deployment or PostgreSQL migration is included.

The bundled [MediaPipe Face Landmarker model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) has SHA-256 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`. Model and package licensing should be reviewed before redistribution.


## Public demo

Vercel builds use the two fictional recordings with precomputed measurements and PDF reports. Uploads, video rendering and Codex access require the local Windows setup above. Set NEXT_PUBLIC_BANTAY_DEMO=1 to preview this mode locally.

## Web companion

1. On Windows, install [uv](https://docs.astral.sh/uv/getting-started/installation/) and [FFmpeg with ffprobe](https://ffmpeg.org/download.html) on PATH. For AI features, install [Codex](https://developers.openai.com/codex/cli/) and sign in with your own ChatGPT account.
2. [Download the project](https://github.com/albusrin-dev/bantay-ai/archive/refs/heads/main.zip), extract it and run **Connect BANTAY Web.cmd**. Leave the terminal open. The first run downloads Python and dependencies.
3. Use the new tab on https://bantay-ai-tau.vercel.app and grant local network access if prompted. Try current Chrome or Edge. If your browser blocks loopback access, use the local Windows dashboard instead.
4. Select **Upload video**. Check the Astra box for transcription and claim review. Without that selection only local processing runs. Your own plan must support the requested model and have allowance remaining. No API key or alternate AI model is used.

The launcher pairs the hosted dashboard with a loopback worker on port 8742. Only run it if you trust the deployed site with access to the web library and the ability to request Codex work. Keep pairing and media links private. The site sends files to your device and stores them under data/web. Selected content is sent to OpenAI for AI tasks. Your Codex login stays on your computer. Stop the worker with Ctrl+C to invalidate pairing. Closing the browser alone does not stop it. Each restart opens a new paired tab.
