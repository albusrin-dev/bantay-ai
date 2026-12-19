import { useState, useRef, useEffect } from "react";
import {
  Play,
  Pause,
  UploadCloud,
  Download,
  Film,
  ChevronsLeft,
  ChevronsRight,
  ArrowRight,
  FileText,
  ArrowUpRight,
} from "lucide-react";
import {
  api,
  downloadUrl,
  date,
  time,
  media,
  report,
  request,
  type Recording,
  type Summary,
  type Pair,
} from "./model";
import { Icon, Evidence } from "./ui";
export function Upload({
  files,
  setFiles,
  ai,
  done,
}: {
  files: File[];
  setFiles: (v: File[]) => void;
  ai: boolean;
  done: (id: string) => void;
}) {
  const [day, dateSet] = useState(""),
    [cloud, set] = useState(false),
    [lang, language] = useState("auto"),
    [busy, wait] = useState(""),
    [err, error] = useState("");
  async function start() {
    try {
      let last = "";
      for (const f of files) {
        wait("Uploading " + f.name);
        const body = new FormData();
        body.set("file", f);
        if (day) body.set("recorded", day);
        body.set("cloud", String(cloud));
        body.set("lang", lang);
        last = (await request("/upload", body)).id;
      }
      done(last);
    } catch (e) {
      error((e as Error).message);
      wait("");
    }
  }
  return (
    <div className="form">
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <UploadCloud size={36} />
        <b>
          {files.length
            ? files.map((x) => x.name).join(", ")
            : "Drop videos here or browse files"}
        </b>
        <small>MP4, MOV, WebM · Up to 2 GB and 2 hours each</small>
        <input
          type="file"
          aria-label="Select videos"
          hidden
          multiple
          accept=".mp4,.webm,.mov"
          onChange={(e) => setFiles(Array.from(e.target.files || []))}
        />
      </label>
      <label>
        Recording date (optional)
        <input
          type="date"
          value={day}
          onChange={(e) => dateSet(e.target.value)}
        />
      </label>
      <small>
        Applies to every file selected. For different dates, upload separately.
      </small>
      <label>
        <input
          disabled={!ai}
          type="checkbox"
          checked={cloud}
          onChange={() => set(!cloud)}
        />
        Transcribe and check claims with GPT-6.3 Astra
      </label>
      {cloud && (
        <select value={lang} onChange={(e) => language(e.target.value)}>
          <option value="auto">
            Detect language · Taglish / Cebuano where supported
          </option>
          <option value="tl">Filipino / Tagalog</option>
          <option value="en">English</option>
        </select>
      )}
      <p>
        {cloud
          ? "Codex sends audio, sampled frames and transcript text to OpenAI. Public searches may include statements. This uses your ChatGPT plan’s Codex allowance. No model switching."
          : "Video playback, face tracking and audio measurements run locally."}{" "}
        {!ai && "Sign in to Codex with ChatGPT to enable Astra."}
      </p>
      {err && <p className="error">{err}</p>}
      <button
        className="primary"
        disabled={!files.length || !!busy}
        onClick={start}
      >
        {busy || "Upload and analyze"}
        <ArrowRight size={17} />
      </button>
    </div>
  );
}
export function Library({
  items,
  select,
  reports,
  upload,
}: {
  items: Summary[];
  select: (id: string) => void;
  reports: boolean;
  upload: () => void;
}) {
  return (
    <div className="form">
      {items.map((r) => (
        <div key={r.id} className="libraryrow">
          {reports ? <FileText /> : <Film />}
          <div className="grow">
            <b>{r.name}</b>
            <small>
              {r.demo ? "Fictional demo · " : ""}
              {date(r.date)} · {r.duration ? time(r.duration) : r.status}
            </small>
          </div>
          {reports ? (
            r.status === "Ready" ? (
              <a className="link" href={report(r.id)}>
                <Download size={15} />
                PDF
              </a>
            ) : (
              <small>{r.status}</small>
            )
          ) : (
            <button className="link" onClick={() => select(r.id)}>
              Open <ArrowUpRight size={16} />
            </button>
          )}
        </div>
      ))}
      <button className="secondary" onClick={upload}>
        <UploadCloud size={17} />
        Upload video
      </button>
    </div>
  );
}
function Duo({ d, p }: { d: Recording; p: Pair }) {
  const left = useRef<HTMLVideoElement>(null),
    right = useRef<HTMLVideoElement>(null),
    [sync, set] = useState(false),
    [audio, listen] = useState(1);
  const clips = [p.left, p.right],
    refs = [left, right];
  function stop() {
    set(false);
    refs.forEach((r) => r.current?.pause());
  }
  function replay(i?: number) {
    stop();
    set(i === undefined);
    refs.forEach(({ current: v }, j) => {
      if (v && (i === undefined || i === j)) {
        v.currentTime = clips[j].t;
        v.muted = i === undefined && j !== audio;
        v.play().catch(stop);
      }
    });
  }
  useEffect(() => {
    refs.forEach(({ current: v }, i) => {
      if (v) v.muted = sync && i !== audio;
    });
  }, [audio, sync]);
  return (
    <>
      <div className="duo">
        {clips.map((s, i) => (
          <div key={i}>
            <h4>
              {i ? "NOW" : "THEN"} <small>{date(i ? d.date : p.date)}</small>
            </h4>
            <video
              playsInline
              ref={refs[i]}
              src={media(i ? d.id : p.previous)}
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = s.t;
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                if (v.currentTime >= s.end) {
                  v.pause();
                  if (refs.every((r) => r.current?.paused)) set(false);
                }
                if (sync && !i && !v.paused) {
                  const b = right.current!,
                    target = p.right.t + v.currentTime - s.t;
                  if (
                    !b.paused &&
                    target < p.right.end &&
                    Math.abs(b.currentTime - target) > 0.25
                  )
                    b.currentTime = target;
                }
              }}
            />
            <div className="row">
              <b>{i ? d.name : p.name}</b>
              <button className="link" onClick={() => replay(i)}>
                <Play size={13} />
                {time(s.t)}
              </button>
            </div>
            <blockquote>“{s.text}”</blockquote>
          </div>
        ))}
      </div>
      <div className="row">
        <button
          className="secondary"
          onClick={() => (sync ? stop() : replay())}
        >
          {sync ? <Pause /> : <Play />}
          {sync ? "Pause" : "Play together"}
        </button>
        <select
          aria-label="Comparison audio"
          value={audio}
          onChange={(e) => listen(+e.target.value)}
        >
          <option value="0">Listen to previous</option>
          <option value="1">Listen to current</option>
        </select>
      </div>
      <div className="explain">
        <b>Potential contradiction</b>
        <p>{p.reason}</p>
      </div>
    </>
  );
}
export function Compare({
  items,
  d,
  initial,
  compare,
  ai,
  upload,
}: {
  items: Summary[];
  d: Recording;
  initial?: Pair;
  compare: (id: string, local: boolean) => void;
  ai: boolean;
  upload: () => void;
}) {
  const [i, set] = useState(Math.max(0, d.comparisons.indexOf(initial!))),
    [id, choose] = useState("");
  const pair = d.comparisons[i];
  return (
    <div className="form">
      {d.demo ? (
        <p>Fictional comparison · Narrated stills from the tutorial</p>
      ) : (
        <>
          <p>
            Select an earlier recording of the same speaker. Both recordings
            need transcripts. Local comparison flags different digits in
            otherwise matching wording.
          </p>
          <div className="row">
            <select
              aria-label="Earlier recording"
              value={id}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">Earlier recording</option>
              {items
                .filter((r) => !r.demo && r.id !== d.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · {date(r.date)}
                  </option>
                ))}
            </select>
            <button
              className="secondary"
              disabled={!!d.job || !id}
              onClick={() => {
                set(0);
                compare(id, true);
              }}
            >
              Compare numbers locally
            </button>
          </div>
          {ai ? (
            <div className="row">
              <small>
                Codex sends both transcripts to GPT-6.3 Astra to review
                positions, timelines and context. Uses your plan allowance.
              </small>
              <button
                className="primary"
                disabled={!id || !!d.job}
                onClick={() => compare(id, false)}
              >
                Compare with Astra
              </button>
            </div>
          ) : (
            <small>
              Sign in to Codex with ChatGPT for GPT-6.3 Astra comparisons.
            </small>
          )}
        </>
      )}
      {d.comparisons.length > 1 && (
        <div className="row">
          <Icon title="Previous pair" onClick={() => set(i - 1)} disabled={!i}>
            <ChevronsLeft />
          </Icon>
          {i + 1} of {d.comparisons.length}
          <Icon
            title="Next pair"
            onClick={() => set(i + 1)}
            disabled={i === d.comparisons.length - 1}
          >
            <ChevronsRight />
          </Icon>
        </div>
      )}
      {pair ? (
        <Duo key={i} d={d} p={pair} />
      ) : (
        <p>
          {d.compared
            ? "No potential conflicts found for this comparison."
            : "No comparisons on file."}
        </p>
      )}
      <button className="link" onClick={upload}>
        <UploadCloud size={15} />
        Upload another recording
      </button>
    </div>
  );
}
export function Export({
  d,
  t,
  track,
}: {
  d: Recording;
  t: number;
  track: number;
}) {
  const [start, from] = useState(0),
    [end, to] = useState(+d.duration.toFixed(3)),
    [brand, write] = useState(""),
    [layout, set] = useState("portrait"),
    [mesh, toggle] = useState(true),
    [reviewed, confirm] = useState(false);
  const [progress, count] = useState(-1),
    [url, done] = useState(""),
    [err, error] = useState("");
  const review = d.claims.length + d.comparisons.length > 0;
  async function render() {
    error("");
    count(0);
    try {
      const { id } = await request("/case/" + d.id + "/export", {
        start,
        end,
        track,
        layout,
        brand,
        mesh,
        reviewed,
      });
      for (;;) {
        const { progress: p } = await request("/exports/" + id);
        if (p < 0)
          throw Error(
            "FFmpeg failed. Check the input and available disk space.",
          );
        count(p);
        if (p === 100) {
          done(downloadUrl(api + "/exports/" + id + "?download=true"));
          break;
        }
        await new Promise((res) => setTimeout(res, 900));
      }
    } catch (e) {
      error((e as Error).message);
      count(-1);
    }
  }
  if (progress >= 0)
    return (
      <div className="form">
        {url ? (
          <a className="primary" href={url}>
            <Download size={17} />
            Download MP4
          </a>
        ) : (
          <>
            <p>Rendering with FFmpeg · {progress}%</p>
            <progress max={100} value={progress} />
            <small>Keep this dialog open to download the clip.</small>
          </>
        )}
      </div>
    );
  return (
    <div className="form">
      <select
        aria-label="Video format"
        value={layout}
        onChange={(e) => set(e.target.value)}
      >
        <option value="portrait">
          9:16 · TikTok, Reels, Shorts · 1080 × 1920
        </option>
        <option value="wide">16:9 · X / Twitter · 1920 × 1080</option>
        <option value="square">1:1 · Square · 1080 × 1080</option>
      </select>
      <div className="row">
        {[start, end].map((v, i) => (
          <div className="grow" key={i}>
            <label>
              {i ? "End" : "Start"} (s)
              <input
                type="number"
                min={0}
                max={d.duration}
                step=".01"
                value={v}
                onChange={(e) => {
                  (i ? to : from)(+e.target.value);
                  confirm(false);
                }}
              />
            </label>
            <button
              className="link"
              onClick={() => {
                (i ? to : from)(+t.toFixed(3));
                confirm(false);
              }}
            >
              Use playhead
            </button>
          </div>
        ))}
      </div>
      <input
        placeholder="Custom branding (optional)"
        value={brand}
        onChange={(e) => write(e.target.value)}
        maxLength={36}
      />
      <label>
        <input type="checkbox" checked={mesh} onChange={() => toggle(!mesh)} />
        Show face landmarks
      </label>
      {review && (
        <>
          <details>
            <summary>Review claims and comparisons in clip</summary>
            {d.claims
              .filter((s) => s.t < end && s.end > start)
              .map((c, i) => (
                <Evidence c={c} key={i} full seek={() => from(c.t)} />
              ))}
            {d.comparisons
              .filter((p) => p.right.t < end && p.right.end > start)
              .map((p, i) => (
                <p key={i}>
                  “{p.left.text}” / “{p.right.text}” · {p.reason}
                </p>
              ))}
          </details>
          <label>
            <input
              type="checkbox"
              checked={reviewed}
              onChange={() => confirm(!reviewed)}
            />
            I reviewed the evidence, wording and clip boundaries for context.
          </label>
        </>
      )}
      {err && <p className="error">{err}</p>}
      <button
        className="primary"
        disabled={review && !reviewed}
        onClick={render}
      >
        <Film size={16} />
        Render clip
      </button>
    </div>
  );
}
