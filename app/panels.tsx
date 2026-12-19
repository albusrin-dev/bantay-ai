import { useState, useEffect, useRef, useMemo } from "react";
import {
  ChartPie,
  ShieldCheck,
  ChevronRight,
  Activity,
  AudioLines,
  MessagesSquare,
  Search,
  Languages,
  Pencil,
  Check,
  X,
  Plus,
  FileUp,
  Play,
  ScanFace,
  ChevronLeft,
  Info,
} from "lucide-react";
import {
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  ReferenceLine,
} from "recharts";
import { animate } from "framer-motion";
import { Evidence, Icon, verdictIcons } from "./ui";
import {
  color,
  labels,
  time,
  at,
  parseSubtitles,
  type Recording,
  type Segment,
  type EventRow,
  type Claim,
} from "./model";
function Count({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const a = animate(0, value, {
      duration: 0.55,
      onUpdate: (x) => {
        if (ref.current) ref.current.textContent = String(Math.round(x));
      },
    });
    return () => a.stop();
  }, [value]);
  return <span ref={ref}>{value}</span>;
}
export function Overview({
  d,
  show,
  compare,
}: {
  d: Recording;
  show: (s?: string) => void;
  compare: () => void;
}) {
  const claims = d.claims.filter((c) => c.status !== "Opinion");
  const n = claims.length;
  const sources = Array.from(
    new Set(claims.flatMap((c) => c.sources.map((s) => s.url))),
  );
  const covered = claims.filter((c) => c.sources.length).length;
  let offset = 0;
  const parts = labels.map((k) => {
    const count = claims.filter((c) => c.status === k).length;
    const len = n ? (count / n) * 100 : 0;
    const start = offset;
    offset += len;
    return { k, count, len, start };
  });
  const [hover, set] = useState<string>();
  return (
    <section className="panel overview">
      <div className="panelhead">
        <h3>
          <ChartPie />
          Analysis overview
        </h3>
        <Icon title="View all claims" onClick={() => show()}>
          <ChevronRight />
        </Icon>
      </div>
      <div className="overviewbody">
        <button
          className="claimchart"
          onClick={() => show(hover)}
          title="View claims"
        >
          <svg viewBox="0 0 120 120">
            <circle
              cx="60"
              cy="60"
              r="51"
              stroke="#202d3c"
              strokeWidth={11}
              fill="none"
            />
            {parts.map(
              ({ k, len, start }) =>
                len > 0 && (
                  <circle
                    key={k}
                    onMouseEnter={() => set(k)}
                    onMouseLeave={() => set(undefined)}
                    cx="60"
                    cy="60"
                    r="51"
                    fill="none"
                    stroke={color[k]}
                    pathLength="100"
                    strokeDasharray={
                      Math.max(0.05, len - (len < 100 ? 1.25 : 0)) + " 100"
                    }
                    strokeDashoffset={-start}
                    strokeWidth={hover === k ? 14 : 11}
                    opacity={!hover || hover === k ? 1 : 0.4}
                  />
                ),
            )}
          </svg>
          <span>
            <strong>
              {hover ? (
                parts.find((p) => p.k === hover)?.count
              ) : (
                <Count value={n} />
              )}
            </strong>
            {hover || "Total claims"}
          </span>
        </button>
        <div className="breakdown">
          {parts.map(({ k, count }) => {
            const I = verdictIcons[k];
            return (
              <button
                key={k}
                onMouseEnter={() => set(k)}
                onMouseLeave={() => set(undefined)}
                onClick={() => show(k)}
              >
                <I size={17} color={color[k]} />
                {k}
                <b>
                  <Count value={count} />
                </b>
              </button>
            );
          })}
        </div>
      </div>
      <div className="stats">
        <button
          onClick={() => show()}
          title="Factual claims with linked evidence"
        >
          <b>
            {n ? (
              <>
                <Count value={Math.round((covered / n) * 100)} />%
              </>
            ) : (
              "—"
            )}
          </b>
          Evidence coverage
        </button>
        <button onClick={() => show("Sources")}>
          <b>
            <Count value={sources.length} />
          </b>
          Sources reviewed
        </button>
        <button onClick={compare} title="Potential contradictions">
          <b>
            <Count value={d.comparisons.length} />
          </b>
          Then vs Now
        </button>
      </div>
    </section>
  );
}
export function EvidencePanel({
  d,
  current,
  seek,
  show,
  focus,
  open,
}: {
  d: Recording;
  current?: Claim;
  seek: (t: number) => void;
  show: () => void;
  focus: (c: Claim) => void;
  open: () => void;
}) {
  const i = current ? d.claims.indexOf(current) : -1;
  return (
    <section className="panel evidence">
      <div className="panelhead">
        <h3>
          <ShieldCheck />
          Evidence assessment
        </h3>
        <button className="link" onClick={show}>
          View all
          <ChevronRight size={15} />
        </button>
      </div>
      {current ? (
        <>
          <Evidence c={current} seek={seek} />
          <div className="cardbottom">
            <button className="link" onClick={open}>
              Review evidence <ChevronRight size={15} />
            </button>
            <div className="flex items-center gap-2">
              <Icon
                disabled={i <= 0}
                title="Previous claim"
                onClick={() => focus(d.claims[i - 1])}
              >
                <ChevronLeft />
              </Icon>
              {i + 1} / {d.claims.length}
              <Icon
                title="Next claim"
                disabled={i >= d.claims.length - 1}
                onClick={() => focus(d.claims[i + 1])}
              >
                <ChevronRight />
              </Icon>
            </div>
          </div>
        </>
      ) : (
        <div className="empty">
          {d.claims.length ? (
            <button onClick={() => focus(d.claims[0])}>
              Jump to the first assessment →
            </button>
          ) : (
            "No assessments yet. Add a transcript or run AI analysis to check statements."
          )}
        </div>
      )}
    </section>
  );
}
const metrics = [
  "Head movement",
  "Head tilt (roll)",
  "Brow height",
  "Lip opening",
  "Jaw opening",
  "Point displacement",
  "Horizontal iris offset",
];
export function Signals({
  d,
  t,
  track,
  seek,
}: {
  d: Recording;
  t: number;
  track: number;
  seek: (t: number) => void;
}) {
  const a = d.audio,
    r = d.tracks[track],
    idx = Math.floor(t * 10),
    row = at(r, t, d.still);
  const [metric, set] = useState(1);
  const data = useMemo(
    () =>
      Array.from(
        { length: Math.min(300, Math.ceil(d.duration * 10)) },
        (_, i) => {
          const sec =
            (i * d.duration) / Math.min(300, Math.ceil(d.duration * 10));
          const point = at(r, sec, d.still);
          return {
            time: time(sec),
            sec,
            pitch: a.hz?.[Math.floor(sec * 10)] || null,
            face: point ? Number(point[metric + 2]) : null,
          };
        },
      ),
    [d, a, r, metric],
  );
  const graph = (key: string, base?: number) => (
    <div
      className="graph"
      onClick={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        seek(((e.clientX - b.left) / b.width) * d.duration);
      }}
    >
      <ResponsiveContainer width="100%" height={86} minWidth={0}>
        <LineChart data={data}>
          <Tooltip
            labelFormatter={(_, p) => p[0]?.payload.time}
            contentStyle={{ background: "#111d2c", border: "none" }}
          />
          <Line
            dataKey={key}
            dot={false}
            type="linear"
            stroke={key === "pitch" ? "#23dbef" : "#b092ff"}
            strokeWidth={1.6}
            isAnimationActive={false}
          />
          {base != null && (
            <ReferenceLine y={base} stroke="#798598" strokeDasharray="4 4" />
          )}
        </LineChart>
      </ResponsiveContainer>
      <i style={{ left: (100 * t) / d.duration + "%" }} />
    </div>
  );
  const pauses = a.events?.filter((e) => e.kind === "Pause").length || 0;
  const pauseSeconds =
    a.events?.reduce((n, e) => n + (e.kind === "Pause" ? e.end - e.t : 0), 0) ||
    0;
  return (
    <section className="panel signals">
      <div className="panelhead">
        <h3>
          <Activity />
          Signal monitor
        </h3>
        <span className="stamp">{time(t)}</span>
      </div>
      <div className="signalbody">
        {a.hz ? (
          <>
            <div className="signalgrid">
              {[
                ["Pitch", a.hz[idx] ? a.hz[idx] + " Hz" : "—"],
                [
                  "Volume",
                  a.db?.[idx] != null ? a.db[idx].toFixed(1) + " dBFS" : "—",
                ],
                ["Speech activity", a.activity + "%"],
                ["Pitch variation", (a.variation ?? "—") + " Hz"],
                ["Speech rate", d.speech.wpm ? d.speech.wpm + " wpm" : "—"],
                ["Pauses", ((pauses * 60) / d.duration).toFixed(1) + "/min"],
              ].map(([k, v]) => (
                <span key={k}>
                  {k}
                  <b>{v}</b>
                </span>
              ))}
            </div>
            <h4>
              Audio waveform <small>±1.5 seconds</small>
            </h4>
            <div className="livewave" aria-label="Synchronized audio amplitude">
              {Array.from({ length: 121 }, (_, j) => (
                <i
                  key={j}
                  style={{
                    height:
                      Math.max(3, a.wave?.[Math.floor(t * 40) + j - 60] || 0) +
                      "%",
                    background: j <= 60 ? "var(--cyan)" : "#425673",
                  }}
                />
              ))}
            </div>
            <h4>
              Pitch history <small>Baseline {a.base ?? "—"} Hz</small>
            </h4>
            {graph("pitch", a.base)}
            <h4>
              Speech activity <small>Level estimate</small>
            </h4>
            <div className="activity">
              {Array.from({ length: 110 }, (_, i) => (
                <button
                  key={i}
                  title={time((i * d.duration) / 110)}
                  onClick={() => seek((i * d.duration) / 110)}
                  style={{
                    background: a.active?.[Math.floor((i * d.duration) / 11)]
                      ? "#2cabbb"
                      : "#243146",
                  }}
                />
              ))}
            </div>
            <h4>
              Frequency spectrum <small>Baseline {a.baseDB ?? "—"} dBFS</small>
            </h4>
            <div className="spectrum">
              {a.spectrum?.[idx]?.map((x, i) => (
                <i key={i} style={{ height: x + "%" }} />
              ))}
            </div>
            <h4>Pauses and speech cues</h4>
            <p>
              {pauses} pauses · {pauseSeconds.toFixed(1)} s of low audio
            </p>
            {d.segments.length > 0 && (
              <p>
                {d.speech.events.filter((e) => e.kind === "Filler").length}{" "}
                segments with filler words ·{" "}
                {d.speech.events.filter((e) => e.kind === "Repeat").length} with
                repetition
              </p>
            )}
            <small>
              These can be cues for reviewing hesitations. Select Observations
              for replay.
            </small>
          </>
        ) : (
          <p>No audio measurements.</p>
        )}
        <h4>
          <ScanFace size={16} />
          Facial movement
        </h4>
        {d.still ? (
          <p>
            The demo uses a narrated still portrait. Upload footage for movement
            and blink data.
          </p>
        ) : r ? (
          <>
            <p>
              {r.rate} blinks/min · {r.seconds} s baseline
            </p>
            <select value={metric} onChange={(e) => set(+e.target.value)}>
              {metrics.map((k, i) => (
                <option key={i} value={i}>
                  {k}
                </option>
              ))}
            </select>
            {graph("face", r.base[metric])}
            <div className="measure">
              <div>
                Measure<b>Current</b>
                <b>Baseline</b>
              </div>
              {metrics.map((s, i) => (
                <div key={i}>
                  {s} {i === 1 ? "°" : "%"}
                  <b>{row?.[i + 2] ?? "—"}</b>
                  <b>{r.base[i]}</b>
                </div>
              ))}
            </div>
            <small>
              Distances use face width. Iris offset uses eye width as a rough
              gaze estimate. Jaw opening uses the model coefficient. Tracks can
              switch across cuts.
            </small>
          </>
        ) : (
          <p>No face samples available.</p>
        )}
        <p className="observed">
          <Info size={15} />
          Observable signals cannot establish intent.
        </p>
      </div>
    </section>
  );
}
export function Transcript({
  d,
  t,
  seek,
  events,
  save,
  translated,
  translate,
  cloud,
  editDemo,
}: {
  d: Recording;
  t: number;
  seek: (t: number, play?: boolean) => void;
  events: EventRow[];
  save: (rows: Segment[]) => void;
  translated: boolean;
  translate: () => void;
  cloud: () => void;
  editDemo: () => void;
}) {
  const [q, search] = useState(""),
    [tab, switchTab] = useState(false),
    [edit, editing] = useState<number>(),
    [draft, change] = useState<Segment>();
  const input = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null);
  const active = d.segments.findIndex((s) => s.t <= t && s.end > t);
  const byTime = useMemo(
    () => new Map(d.claims.map((c) => [c.t, c])),
    [d.claims],
  );
  useEffect(() => {
    const node = list.current?.querySelector<HTMLElement>(".active");
    if (node && list.current && !tab && !q && edit === undefined)
      list.current.scrollTop = node.offsetTop - list.current.offsetTop - 60;
  }, [active, tab, q, edit]);
  const add = () => {
    if (d.demo) {
      editDemo();
      return;
    }
    editing(-1);
    change({
      text: "",
      speaker: "Speaker 01",
      t: +t.toFixed(2),
      end: +Math.min(t + 4, d.duration).toFixed(3),
    });
  };
  const submit = () => {
    if (!draft?.text.trim()) return;
    save(
      edit === -1
        ? [...d.segments, draft]
        : d.segments.map((s, i) => (i === edit ? draft : s)),
    );
    editing(undefined);
  };
  return (
    <section className="panel transcript">
      <div className="panelhead">
        <div className="tabs">
          <button
            className={!tab ? "selected" : ""}
            onClick={() => switchTab(false)}
          >
            <MessagesSquare />
            Transcript
          </button>
          <button
            className={tab ? "selected" : ""}
            onClick={() => switchTab(true)}
          >
            <AudioLines />
            Observations
          </button>
        </div>
        <Icon
          title="Search transcript or events"
          onClick={() => input.current?.focus()}
        >
          <Search />
        </Icon>
      </div>
      <div className="search flex items-center">
        <Search size={15} />
        <input
          ref={input}
          placeholder={tab ? "Find an event" : "Search transcript"}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {!tab && (
          <>
            <Icon
              title="English translation"
              active={translated}
              onClick={
                d.segments.some((s) => s.translation) ? translate : cloud
              }
            >
              <Languages />
            </Icon>
            <label className="icon" title="Import SRT or VTT">
              <FileUp />
              <input
                type="file"
                hidden
                accept=".srt,.vtt"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) save(parseSubtitles(await file.text()));
                  e.target.value = "";
                }}
              />
            </label>
            <Icon title="Add timestamped segment" onClick={add}>
              <Plus />
            </Icon>
          </>
        )}
      </div>
      {edit !== undefined && draft && (
        <div className="editor">
          <div className="row">
            <input
              aria-label="Speaker"
              value={draft.speaker}
              onChange={(e) => change({ ...draft, speaker: e.target.value })}
            />
            {(["t", "end"] as const).map((k) => (
              <input
                key={k}
                type="number"
                aria-label={k === "t" ? "Start in seconds" : "End in seconds"}
                value={draft[k]}
                step=".01"
                onChange={(e) => change({ ...draft, [k]: +e.target.value })}
              />
            ))}
          </div>
          <textarea
            aria-label="Transcript text"
            value={draft.text}
            onChange={(e) => change({ ...draft, text: e.target.value })}
          />
          <div className="row">
            <small>Saving clears dependent assessments.</small>
            <Icon title="Cancel" onClick={() => editing(undefined)}>
              <X />
            </Icon>
            <Icon title="Save correction" onClick={submit}>
              <Check />
            </Icon>
          </div>
        </div>
      )}
      {d.transcriber === "GPT-6.3 Astra" && (
        <div className="timing">
          Estimated timing · Speaker labels can restart with each audio block.
          Check names, times and quotes before sharing.
        </div>
      )}
      <div className="lines" ref={list}>
        {tab
          ? events
              .filter(
                (e) =>
                  !e.claim &&
                  (e.text + e.kind).toLowerCase().includes(q.toLowerCase()),
              )
              .map((e, i) => (
                <button
                  className="line"
                  key={i}
                  onClick={() => seek(e.t, true)}
                >
                  <span>{time(e.t)}</span>
                  <div>
                    <b style={{ color: color[e.kind] }}>{e.kind}</b>
                    {e.text}
                  </div>
                  <Play size={14} />
                </button>
              ))
          : d.segments.map((s, i) => {
              const c = byTime.get(s.t);
              return (
                (s.text + s.speaker + (s.translation || ""))
                  .toLowerCase()
                  .includes(q.toLowerCase()) && (
                  <div
                    className={"line " + (active === i ? "active" : "")}
                    key={i}
                  >
                    <button onClick={() => seek(s.t)}>
                      <span>{time(s.t)}</span>
                      <div>
                        <b>
                          {s.speaker}
                          {c && (
                            <em style={{ color: color[c.status] }}>
                              {c.status}
                            </em>
                          )}
                        </b>
                        {(translated && s.translation) || s.text}
                      </div>
                    </button>
                    <Icon
                      title="Edit segment"
                      onClick={() => {
                        if (d.demo) {
                          editDemo();
                          return;
                        }
                        editing(i);
                        change(s);
                      }}
                    >
                      <Pencil />
                    </Icon>
                  </div>
                )
              );
            })}
        {!tab && !d.segments.length && (
          <div className="empty">
            Import SRT or VTT, add a timed segment, or transcribe with Astra.
          </div>
        )}
      </div>
      {!d.demo && (
        <div className="cardbottom">
          <small>{d.transcriber || "Local transcript"}</small>
          <button className="link" disabled={!!d.job} onClick={cloud}>
            {d.resume ? "Resume analysis" : "Run AI analysis"}{" "}
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </section>
  );
}
