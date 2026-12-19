"use client";
import { hosted, connected } from "./model";
import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  LayoutDashboard,
  FolderOpen,
  GitCompareArrows,
  FileText,
  Settings,
  Download,
  Upload,
  CalendarDays,
  Clock3,
  Film,
  ShieldCheck,
  X,
  LoaderCircle,
  ArrowUpRight,
  Video,
  RefreshCw,
} from "lucide-react";
import { Player, Timeline } from "./player";
import { Overview, EvidencePanel, Signals, Transcript } from "./panels";
import {
  type Recording,
  type Summary,
  type Claim,
  type Pair,
  type EventRow,
  time,
  date,
  request,
  report,
  disclaimer,
  labels,
} from "./model";
import { Icon, Modal, Menu, Evidence } from "./ui";
import { Upload as UploadForm, Library, Compare, Export } from "./actions";
const nav = [
  ["Analysis", LayoutDashboard],
  ["Library", FolderOpen],
  ["Then vs Now", GitCompareArrows],
  ["Reports", FileText],
] as const;
export default function App() {
  const [d, record] = useState<Recording>(),
    [items, list] = useState<Summary[]>([]),
    [ai, online] = useState(false);
  const [testing, setTesting] = useState(false);
  const [verified, setVerified] = useState("");
  const [testError, setTestError] = useState("");
  const [t, setTime] = useState(0),
    [track, subject] = useState(0),
    [translated, translate] = useState(false),
    [focus, select] = useState<Claim>(),
    [pair, choose] = useState<Pair>();
  const [dialog, set] = useState(""),
    [filter, narrow] = useState("All"),
    [files, pick] = useState<File[]>([]),
    [err, error] = useState(""),
    [drag, drop] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const [opening, reopen] = useState(0);
  const [pending, stage] = useState<SegmentList>();
  const sequence = useRef(0);
  const fail = (e: unknown) =>
    error((e as Error).message || "Unable to complete request.");
  const library = useCallback(async () => {
    const result = await request("/library");
    list(result.items);
    online(result.ai);
    if (!result.ai) setVerified("");
  }, []);
  async function testCodex() {
    setTesting(true);
    setTestError("");
    setVerified("");
    try {
      const status = await request("/codex/test", {});
      if (status.verified)
        setVerified(
          new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        );
    } catch (e) {
      setTestError((e as Error).message);
    } finally {
      setTesting(false);
      library().catch(fail);
    }
  }
  const load = useCallback(
    async (id: string, reset = true) => {
      const now = ++sequence.current;
      try {
        const next = await request("/case/" + id);
        if (now !== sequence.current) return;
        if (reset) {
          reopen((n) => n + 1);
          subject(0);
          setTime(next.start || 0);
          translate(false);
          set("");
          error("");
          select(undefined);
        }
        record(next);
        await library();
      } catch (e) {
        fail(e);
      }
    },
    [library],
  );
  useEffect(() => {
    load("demo");
  }, [load]);
  useEffect(() => {
    if (!d?.job) return;
    let live = true;
    const timer = setInterval(async () => {
      try {
        const res = await request("/jobs/" + d.id);
        if (live && res.job !== d.job) load(d.id, false);
      } catch (e) {
        fail(e);
      }
    }, 1200);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [d, load]);
  const seek = useCallback(
    (value: number, play = false) => {
      if (!video.current || !d) return;
      select(undefined);
      const pos = Math.max(0, Math.min(d.duration, value));
      video.current.currentTime = pos;
      setTime(pos);
      if (play) video.current.play().catch(fail);
    },
    [d],
  );
  const events = useMemo<EventRow[]>(
    () =>
      d
        ? [
            ...d.claims.map((c) => ({ ...c, kind: c.status, claim: c })),
            ...d.comparisons.map((p) => ({
              ...p.right,
              kind: "Conflict",
              pair: p,
              text: p.reason,
            })),
            ...(d.audio.events || []),
            ...(d.speech.events || []),
            ...(d.tracks[track]?.blinks.map((t) => ({
              t,
              end: t + 0.2,
              kind: "Blink",
              text: "Estimated eye closure and reopening.",
            })) || []),
          ].sort((a, b) => a.t - b.t)
        : [],
    [d, track],
  );
  function close() {
    set("");
    error("");
    choose(undefined);
  }
  function show(name: string) {
    error("");
    video.current?.pause();
    if (name === "Upload video") pick([]);
    if (
      [
        "Library",
        "Then vs Now",
        "Reports",
        "Upload video",
        "Settings",
        "AI analysis",
      ].includes(name)
    )
      library().catch(fail);
    set(
      hosted &&
        ["Settings", "AI analysis", "Upload video", "Export video"].includes(
          name,
        )
        ? "Connect your computer"
        : name,
    );
  }
  function openClaims(k = "All") {
    narrow(k);
    show("Evidence review");
  }
  function focusClaim(c: Claim) {
    close();
    seek(c.t);
    select(c);
  }
  function selectEvent(e: EventRow) {
    if (e.claim) focusClaim(e.claim);
    else if (e.pair) {
      choose(e.pair);
      seek(e.t);
      show("Then vs Now");
    } else seek(e.t);
  }
  function save(rows: SegmentList) {
    if (d?.demo) {
      show("Demo mode");
      return;
    }
    if (!rows.length) {
      error("No valid timed segments found. Use SRT or WebVTT.");
      return;
    }
    stage(rows);
    show("Save transcript");
  }
  async function mutate(path: string, body: unknown = {}, method = "POST") {
    try {
      await request("/case/" + d!.id + path, body, method);
      select(undefined);
      close();
      await load(d!.id, false);
    } catch (e) {
      fail(e);
    }
  }
  const current = useMemo(
    () =>
      focus && t >= focus.t - 0.01 && t < focus.end
        ? focus
        : d?.claims.findLast((c) => c.t <= t + 0.001),
    [d, focus, t],
  );
  function dropped(e: React.DragEvent) {
    e.preventDefault();
    drop(false);
    if (e.dataTransfer.files.length) {
      show("Upload video");
      pick(Array.from(e.dataTransfer.files));
    }
  }
  const alert = err && (
    <div className="error row">
      {err}
      <Icon title="Dismiss" onClick={() => error("")}>
        <X />
      </Icon>
    </div>
  );
  return (
    <div
      className="workspace"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dialog) drop(true);
      }}
      onDrop={dropped}
      onDragLeave={(e) => {
        if (!e.relatedTarget) drop(false);
      }}
    >
      <header className="bar">
        <div className="frame barin">
          <button
            className="brand"
            onClick={() => load("demo")}
            title="BANTAY AI · Open tutorial"
          >
            <svg
              viewBox="0 0 48 48"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.4"
            >
              <path d="M6 18V13L24 3l18 10v5M42 30v5L24 45 6 35v-5" />
              <path d="M2 24Q24 -1 46 24 24 49 2 24Z" />
              <circle cx="24" cy="24" r="6" strokeWidth="4.2" />
            </svg>
            <b>
              BANTAY <span>AI</span>
            </b>
          </button>
          <nav>
            {nav.map(([s, I]) => (
              <button
                key={s}
                className={s === "Analysis" ? "active" : ""}
                onClick={() =>
                  s === "Analysis"
                    ? window.scrollTo({ top: 0, behavior: "smooth" })
                    : show(s)
                }
              >
                <I />
                {s}
              </button>
            ))}
          </nav>
          <div className="system">
            <button onClick={() => show("Settings")}>
              <i className={ai ? "online" : ""} />
              {d
                ? hosted
                  ? "Public demo"
                  : ai
                    ? "Codex signed in"
                    : "Local mode"
                : "Connecting"}
            </button>
            <Icon title="Settings" onClick={() => show("Settings")}>
              <Settings />
            </Icon>
          </div>
        </div>
      </header>
      <main className="frame">
        {!dialog && alert}
        {d ? (
          <>
            <div className="titlebar">
              <div className="titletext">
                <div className="title">
                  <h1>{d.name}</h1>
                  {d.demo && (
                    <button className="demo" onClick={() => show("Demo mode")}>
                      Demo mode
                    </button>
                  )}
                </div>
                <div className="metadata">
                  <span>
                    <CalendarDays />
                    {date(d.date)}
                  </span>
                  <u />
                  <span>
                    <Clock3 />
                    {time(d.duration)}
                  </span>
                  <u />
                  <span>
                    <Film />
                    {d.height ? d.height + "p · MP4" : "Video"}
                  </span>
                  {d.demo && (
                    <>
                      <u />
                      <span>Fictional sample</span>
                    </>
                  )}
                </div>
              </div>
              <div className="actions">
                <Menu
                  label={
                    <>
                      <Download />
                      Export
                    </>
                  }
                >
                  {d.job || !d.duration ? (
                    <small>Available after processing</small>
                  ) : (
                    <>
                      <button onClick={() => show("Export video")}>
                        <Video />
                        Video clip
                      </button>
                      <a href={report(d.id, track)}>
                        <FileText />
                        PDF report
                      </a>
                    </>
                  )}
                </Menu>
                <button
                  className="primary"
                  onClick={() => show("Upload video")}
                >
                  <Upload />
                  Upload video
                </button>
              </div>
            </div>
            {d.error && <div className="error">{d.error}</div>}
            {d.resume && !d.job && (
              <div className="job">
                Analysis paused. Completed steps are saved.
                <button className="link" onClick={() => show("AI analysis")}>
                  Resume analysis →
                </button>
              </div>
            )}
            {d.job && (
              <div className="job">
                <LoaderCircle className="animate-spin" size={17} />
                {d.job} · You can continue browsing the library.
              </div>
            )}
            {d.duration ? (
              <div className="dashboard" key={d.id + opening}>
                <div className="leftcol">
                  <Player
                    {...{ d, t, seek, track, video, translated }}
                    onTime={setTime}
                    setTrack={subject}
                  />
                  <Timeline {...{ d, t, seek, events }} choose={selectEvent} />
                  <Transcript
                    {...{ d, t, seek, events, save, translated }}
                    translate={() => translate(!translated)}
                    editDemo={() => show("Demo mode")}
                    cloud={() => show(d.demo ? "Demo mode" : "AI analysis")}
                  />
                </div>
                <div className="rightcol">
                  <Overview
                    d={d}
                    show={openClaims}
                    compare={() => show("Then vs Now")}
                  />
                  <EvidencePanel
                    {...{ d, current, seek }}
                    focus={focusClaim}
                    show={() => openClaims()}
                    open={() => openClaims("Current")}
                  />
                  <Signals {...{ d, t, track, seek }} />
                </div>
              </div>
            ) : (
              <div className="panel empty">
                {d.job
                  ? "Preparing playback…"
                  : "Choose another recording from the library or upload a new one."}
              </div>
            )}
            <footer>
              <p>
                <ShieldCheck />
                {disclaimer}
              </p>
              <b>Every Statement. Every Evidence. Every Truth.</b>
            </footer>
          </>
        ) : (
          <div className="waiting">
            {connected && err && (
              <p>
                Start Connect BANTAY Web.cmd and allow local network access in
                the tab it opens. <a href="/">Back to demo</a>
              </p>
            )}
            <button className="secondary" onClick={() => load("demo")}>
              <RefreshCw className={err ? "" : "animate-spin"} />
              {err ? "Reconnect to local server" : "Opening workspace"}
            </button>
          </div>
        )}
      </main>
      {drag && (
        <div className="dropwindow">
          <Upload size={42} />
          Drop videos to analyze
        </div>
      )}
      {dialog && d && (
        <Modal title={dialog} close={close} wide={dialog === "Then vs Now"}>
          {alert}
          {dialog === "Connect your computer" && (
            <div className="form">
              <p>
                Use your own videos on this site. The Windows companion handles
                uploads, playback and exports on your PC.
              </p>
              <p>
                Install FFmpeg and uv, then sign in to Codex with ChatGPT.
                Download and extract the ZIP and run{" "}
                <b>Connect BANTAY Web.cmd</b>. Allow local network access in the
                new tab.
              </p>
              <p>
                Enable Astra when uploading to send selected content to Codex
                using your plan allowance. No API key required.
              </p>
              <a
                className="primary"
                href="https://github.com/albusrin-dev/bantay-ai/archive/refs/heads/main.zip"
              >
                Download Windows companion
              </a>
              <a href="https://github.com/albusrin-dev/bantay-ai#web-companion">
                Setup and privacy guide
              </a>
            </div>
          )}
          {dialog === "Upload video" && (
            <UploadForm files={files} setFiles={pick} ai={ai} done={load} />
          )}
          {["Library", "Reports"].includes(dialog) && (
            <Library
              items={items}
              select={load}
              reports={dialog === "Reports"}
              upload={() => show("Upload video")}
            />
          )}
          {dialog === "Export video" && <Export {...{ d, t, track }} />}
          {dialog === "Then vs Now" && (
            <Compare
              {...{ items, d, ai }}
              initial={pair}
              compare={async (id, local) => {
                if (!local) return mutate("/compare/" + id);
                try {
                  const result = await request(
                    "/case/" + d.id + "/compare/" + id + "?local=true",
                    {},
                  );
                  error(
                    result.matches
                      ? ""
                      : "No matching statements with changed figures in this pair.",
                  );
                  await load(d.id, false);
                } catch (e) {
                  fail(e);
                }
              }}
              upload={() => show("Upload video")}
            />
          )}
          {dialog === "Save transcript" && (
            <div className="form">
              <p>
                Replace the transcript with {pending?.length} segments? Saving
                clears related claims, translations and comparison results.
                Re-run analysis to check the revised text.
              </p>
              <button
                className="primary"
                onClick={() => mutate("/transcript", pending, "PUT")}
              >
                Save transcript
              </button>
            </div>
          )}
          {dialog === "Evidence review" && (
            <div className="form">
              {d.demo && (
                <small>
                  Fictional exercise records · For demonstration only
                </small>
              )}
              <select
                aria-label="Filter assessments"
                value={filter}
                onChange={(e) => narrow(e.target.value)}
              >
                {["All", "Current", ...labels, "Opinion", "Sources"].map(
                  (v) => (
                    <option key={v}>{v}</option>
                  ),
                )}
              </select>
              {filter === "Sources"
                ? Array.from(
                    new Map(
                      d.claims.flatMap((c) =>
                        c.sources.map((s) => [s.url, s] as const),
                      ),
                    ).values(),
                  ).map((s) => (
                    <a
                      className="source"
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span>
                        {s.title} · {s.date}
                      </span>
                      <ArrowUpRight size={16} />
                    </a>
                  ))
                : d.claims
                    .filter(
                      (c) =>
                        filter === "All" ||
                        c.status === filter ||
                        (filter === "Current" && c === current),
                    )
                    .map((c, i) => (
                      <Evidence key={i} c={c} full seek={() => focusClaim(c)} />
                    ))}
              {(!d.claims.length ||
                (!["All", "Sources", "Current"].includes(filter) &&
                  !d.claims.some((c) => c.status === filter))) && (
                <p>No matching assessments.</p>
              )}
              {!d.demo && (
                <button className="link" onClick={() => show("AI analysis")}>
                  Run AI analysis →
                </button>
              )}
            </div>
          )}
          {dialog === "Demo mode" && (
            <div className="form">
              <p>
                This tutorial uses a generated portrait, synthetic narration and
                fictional statements and records. Pitch and waveform come from
                that narration. Landmarks are measured on the still portrait.
                Movement rates are unavailable.
              </p>
              <p>
                Upload your own recording to edit transcripts, measure movement
                or request live verification.
              </p>
              <button className="primary" onClick={() => show("Upload video")}>
                Upload video
              </button>
            </div>
          )}
          {dialog === "AI analysis" && (
            <div className="form">
              {ai ? (
                <>
                  <p>
                    Codex sends{" "}
                    {d.segments.length && d.resume?.offset === undefined
                      ? "the existing transcript"
                      : "audio, sampled frames and transcript text"}{" "}
                    to GPT-6.3 Astra for analysis. Web searches may contain
                    statements from the recording. This uses your ChatGPT plan’s
                    Codex allowance. If Astra is unavailable, processing stops.
                  </p>
                  <button
                    className="primary"
                    disabled={!!d.job}
                    onClick={() => mutate("/ai")}
                  >
                    {d.resume ? "Resume analysis" : "Start analysis"}
                  </button>
                </>
              ) : (
                <p>
                  Sign in to Codex with ChatGPT on this computer. Use Settings
                  to test GPT-6.3 Astra.
                </p>
              )}
            </div>
          )}
          {dialog === "Settings" && (
            <div className="form">
              <div className="codex-card">
                <div className="codex-heading">
                  <ShieldCheck size={21} />
                  <strong>GPT-6.3 Astra</strong>
                  <span className={ai ? "connected" : ""}>
                    {ai ? "Signed in" : "Offline"}
                  </span>
                </div>
                <dl>
                  <dt>Connection</dt>
                  <dd>Codex · ChatGPT</dd>
                  <dt>Reasoning</dt>
                  <dd>Max</dd>
                  <dt>Other models</dt>
                  <dd>Disabled</dd>
                </dl>
                <p>
                  {ai
                    ? "Analysis uses your Codex allowance. A connection test sends a short prompt without any recording."
                    : "Sign in with ChatGPT in Codex on this computer, then refresh. You can still use the local tools."}
                </p>
                <button
                  className="secondary"
                  disabled={testing}
                  onClick={ai ? testCodex : () => library().catch(fail)}
                >
                  {testing ? (
                    <LoaderCircle className="animate-spin" size={16} />
                  ) : (
                    <RefreshCw size={16} />
                  )}
                  {testing
                    ? "Contacting Astra…"
                    : ai
                      ? "Test Astra connection"
                      : "Refresh sign-in"}
                </button>
                <div role="status">
                  {testError ? (
                    <p className="error">{testError}</p>
                  ) : (
                    verified &&
                    ai && (
                      <small className="connected">
                        Astra responded at {verified} · Max reasoning
                      </small>
                    )
                  )}
                </div>
              </div>
              <h4>Methodology</h4>
              <p>
                Baselines use up to the first 30 usable seconds. Audio activity
                includes background noise. Long pauses are low-level audio
                lasting at least 0.8 s. Filler words and repeated words are
                transcript cues only.
              </p>
              <p>{disclaimer}</p>
              <button className="secondary" onClick={() => load("demo")}>
                Open fictional demo
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
type SegmentList = Recording["segments"];
