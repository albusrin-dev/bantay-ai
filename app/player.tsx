import { useState, useRef, useEffect, useMemo, type RefObject } from "react";
import {
  Play,
  Pause,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  ClosedCaption,
  Layers3,
  ScanFace,
  SlidersHorizontal,
  Check,
  Activity,
  RotateCcw,
} from "lucide-react";
import {
  type Recording,
  type EventRow,
  media,
  time,
  pad,
  at,
  color,
  labels,
} from "./model";
import { Menu, Icon } from "./ui";

function Mesh({
  value,
  d,
  scan,
  mesh,
  opacity,
}: {
  value: string;
  d: Recording;
  scan: boolean;
  mesh: boolean;
  opacity: number;
}) {
  const { points, x, y, w, h, path } = useMemo(() => {
    const raw = new Uint16Array(
      Uint8Array.from(atob(value), (b) => b.charCodeAt(0)).buffer,
    );
    const points = Array.from({ length: raw.length / 2 }, (_, i) => [
      (raw[2 * i] * d.width) / 65535,
      (raw[2 * i + 1] * d.height) / 65535,
    ]);
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    const width = Math.max(...xs) - Math.min(...xs),
      height = Math.max(...ys) - Math.min(...ys);
    const x = Math.min(...xs) - width * 0.12,
      y = Math.min(...ys) - height * 0.11,
      w = width * 1.24,
      h = height * 1.2;
    const path = d.edges
      .map(([a, b]) => "M" + points[a] + "L" + points[b])
      .join("");
    return { points, x, y, w, h, path };
  }, [value, d]);
  const l = w * 0.09,
    r = d.width / 520;
  return (
    <svg
      className="mesh"
      viewBox={`0 0 ${d.width} ${d.height}`}
      style={{ opacity }}
      aria-hidden
    >
      {mesh && (
        <g>
          <path
            d={path}
            stroke="#5df9ff"
            strokeWidth={r * 0.46}
            opacity=".42"
            fill="none"
          />
          {points.map(([a, b], i) => (
            <circle
              key={i}
              cx={a}
              cy={b}
              r={r * 1.02}
              fill="#8bffff"
              opacity=".92"
            />
          ))}
        </g>
      )}
      {scan && (
        <>
          <defs>
            <linearGradient id="beam">
              <stop stopColor="#00e9ff" stopOpacity="0" />
              <stop offset=".5" stopColor="#42faff" stopOpacity=".75" />
              <stop offset="1" stopColor="#00e9ff" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect x={x} y={y} width={w} height={r} fill="url(#beam)">
            <animate
              attributeName="y"
              values={y + ";" + (y + h) + ";" + y}
              dur="7s"
              repeatCount="indefinite"
            />
          </rect>
        </>
      )}
      <path
        d={`M${x + l} ${y}h${-l}v${l}M${x + w - l} ${y}h${l}v${l}M${x} ${y + h - l}v${l}h${l}M${x + w - l} ${y + h}h${l}v${-l}`}
        fill="none"
        stroke="#29edff"
        strokeWidth={r * 1.45}
      />
    </svg>
  );
}
type Props = {
  d: Recording;
  t: number;
  seek: (t: number, play?: boolean) => void;
};
export function Player({
  d,
  t,
  seek,
  video,
  onTime,
  track,
  setTrack,
  translated,
}: {
  video: RefObject<HTMLVideoElement | null>;
  onTime: (n: number) => void;
  track: number;
  setTrack: (n: number) => void;
  translated: boolean;
} & Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false),
    [muted, mute] = useState(false),
    [volume, vol] = useState(1),
    [speed, rate] = useState(1),
    [full, setFull] = useState(false);
  const [cc, setCC] = useState(false),
    [mesh, setMesh] = useState(true),
    [scan, setScan] = useState(true),
    [opacity, fade] = useState(1);
  const row = at(d.tracks[track], t, d.still);
  const sub = cc ? d.segments.find((x) => x.t <= t && x.end > t) : null;
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    v.paused ? v.play().catch(() => {}) : v.pause();
  };
  useEffect(() => {
    const change = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", change);
    let raf = 0,
      prev = 0;
    const sync = (now: number) => {
      if (video.current && now - prev >= 70) {
        onTime(video.current.currentTime);
        prev = now;
      }
      raf = requestAnimationFrame(sync);
    };
    if (playing) raf = requestAnimationFrame(sync);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("fullscreenchange", change);
    };
  }, [playing, video, onTime]);
  function step(delta: number) {
    video.current?.pause();
    seek(t + delta / d.fps);
  }
  const pct = (100 * t) / d.duration;
  return (
    <div
      className="player"
      ref={ref}
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).matches("button,input,select")) return;
        if (e.key === " ") {
          e.preventDefault();
          toggle();
        }
        if (e.key === "ArrowRight") step(1);
        if (e.key === "ArrowLeft") step(-1);
      }}
    >
      <video
        ref={video}
        preload="auto"
        playsInline
        src={media(d.id)}
        onPlay={() => setPlaying(true)}
        onPause={(e) => {
          onTime(e.currentTarget.currentTime);
          setPlaying(false);
        }}
        onLoadedMetadata={() => seek(d.start || 0)}
        onSeeked={(e) => onTime(e.currentTarget.currentTime)}
        onClick={toggle}
      />
      {row && (mesh || scan) && (
        <Mesh value={row[1]} d={d} mesh={mesh} scan={scan} opacity={opacity} />
      )}
      <div className="toptools flex justify-between">
        {d.tracks.length > 0 ? (
          <Menu
            align="left"
            label={
              <>
                <ScanFace size={17} />
                Subject {pad(track + 1)}
              </>
            }
          >
            <small>Tracked subjects</small>
            {d.tracks.map((r, i) => (
              <button
                key={i}
                onClick={() => {
                  setTrack(i);
                  if (!at(r, t, d.still)) seek(r.start);
                }}
              >
                Subject {pad(i + 1)} · {time(r.start)}
                {track === i && <Check size={14} />}
              </button>
            ))}
          </Menu>
        ) : (
          <span className="noFace">
            {d.job ? "Processing" : "No face track"}
          </span>
        )}
        <Menu
          label={
            <>
              <Layers3 size={16} />
              Overlays
            </>
          }
        >
          <label>
            Face landmarks
            <input
              type="checkbox"
              checked={mesh}
              onChange={() => setMesh(!mesh)}
            />
          </label>
          <label>
            Scan line
            <input
              type="checkbox"
              checked={scan}
              onChange={() => setScan(!scan)}
            />
          </label>
          <label>
            Subtitles
            <input type="checkbox" checked={cc} onChange={() => setCC(!cc)} />
          </label>
          <label>
            Opacity
            <input
              aria-label="Overlay opacity"
              type="range"
              min="0"
              max="1"
              step=".05"
              value={opacity}
              onChange={(e) => fade(+e.target.value)}
            />
          </label>
        </Menu>
      </div>
      {sub && (
        <div className="subtitle">
          <span>{(translated && sub.translation) || sub.text}</span>
        </div>
      )}
      <div className="transport">
        <input
          className="seek"
          type="range"
          aria-label="Seek video"
          min={0}
          max={d.duration}
          step=".001"
          value={t}
          onChange={(e) => seek(+e.target.value)}
          style={{
            background: `linear-gradient(to right,var(--cyan) ${pct}%,#ffffff55 ${pct}%)`,
          }}
        />
        <div className="controls flex items-center">
          <Icon title={playing ? "Pause" : "Play"} onClick={toggle}>
            {playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </Icon>
          <Icon title="Previous frame" onClick={() => step(-1)}>
            <StepBack fill="currentColor" />
          </Icon>
          <Icon title="Next frame" onClick={() => step(1)}>
            <StepForward fill="currentColor" />
          </Icon>
          <div className="volume flex items-center">
            <Icon
              title={muted ? "Unmute" : "Mute"}
              onClick={() => {
                video.current!.muted = !muted;
                mute(!muted);
              }}
            >
              {muted || !volume ? <VolumeX /> : <Volume2 />}
            </Icon>
            <input
              type="range"
              aria-label="Volume"
              min="0"
              max="1"
              step=".02"
              value={muted ? 0 : volume}
              onChange={(e) => {
                vol(+e.target.value);
                mute(false);
                video.current!.muted = false;
                video.current!.volume = +e.target.value;
              }}
            />
          </div>
          <span className="time">
            {time(t)} <i>/</i> <span>{time(d.duration)}</span>
          </span>
          <div className="grow" />
          <span className="slow">
            <Icon
              title="Replay 5 seconds at half speed"
              onClick={() => {
                video.current!.playbackRate = 0.5;
                rate(0.5);
                seek(t - 5, true);
              }}
            >
              <RotateCcw />
            </Icon>
          </span>
          <Menu up title="Playback speed" label={speed + "×"}>
            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((v) => (
              <button
                key={v}
                onClick={() => {
                  video.current!.playbackRate = v;
                  rate(v);
                }}
              >
                {v}× {speed === v && <Check size={14} />}
              </button>
            ))}
          </Menu>
          <Icon title="Subtitles" active={cc} onClick={() => setCC(!cc)}>
            <ClosedCaption />
          </Icon>
          <Icon
            title="Fullscreen"
            onClick={() =>
              full
                ? document.exitFullscreen()
                : ref.current?.requestFullscreen()
            }
          >
            {full ? <Minimize /> : <Maximize />}
          </Icon>
        </div>
      </div>
    </div>
  );
}

export function Timeline({
  d,
  t,
  seek,
  events,
  choose,
}: Props & { events: EventRow[]; choose: (e: EventRow) => void }) {
  const [hide, set] = useState<string[]>(["Pitch", "Blink", "Filler"]);
  const [hover, over] = useState<EventRow>();
  const [selected, select] = useState<EventRow>();
  const toggle = (v: string) =>
    set(hide.includes(v) ? hide.filter((k) => k !== v) : [...hide, v]);
  const kinds = Array.from(new Set([...labels, ...events.map((e) => e.kind)]));
  const bars = useMemo(() => {
    const wave = d.audio.wave || [];
    const count = Math.min(320, wave.length);
    return Array.from({ length: count }, (_, i) => {
      const arr = wave.slice(
        Math.floor((i * wave.length) / count),
        Math.floor(((i + 1) * wave.length) / count),
      );
      return Math.max(2, Math.pow(Math.max(...arr) / 100, 0.82) * 58);
    });
  }, [d]);
  const pct = (t * 100) / d.duration;
  return (
    <section className="panel timeline">
      <div className="panelhead">
        <h3>
          <Activity />
          Event timeline
        </h3>
        <Menu
          label={
            <>
              <SlidersHorizontal size={14} />
              Filters
            </>
          }
        >
          {kinds.map((k) => (
            <label key={k}>
              <i style={{ background: color[k] }} />
              {k}
              <input
                type="checkbox"
                checked={!hide.includes(k)}
                onChange={() => toggle(k)}
              />
            </label>
          ))}
          <button onClick={() => set([])}>Show all events</button>
        </Menu>
      </div>
      <div
        className="track"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          seek(((e.clientX - r.x) / r.width) * d.duration);
          select(undefined);
        }}
      >
        <svg preserveAspectRatio="none" viewBox="0 0 960 62" className="wave">
          {bars.map((v, i) => (
            <rect
              key={i}
              x={(i * 960) / bars.length}
              width={Math.min(3, 650 / bars.length)}
              y={31 - v / 2}
              height={v}
              rx="1"
              fill={(i * 100) / bars.length <= pct ? "#25def6" : "#41566d"}
            />
          ))}
        </svg>
        <div className="ticks">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{time((d.duration * i) / 6)}</span>
          ))}
        </div>
        {events
          .filter((e) => !hide.includes(e.kind))
          .map((e, i) => (
            <button
              key={i}
              aria-label={time(e.t) + " " + e.kind}
              onMouseEnter={() => over(e)}
              onMouseLeave={() => over(undefined)}
              onFocus={() => over(e)}
              onBlur={() => over(undefined)}
              onClick={(ev) => {
                ev.stopPropagation();
                select(e);
                choose(e);
              }}
              className={
                "marker " +
                (e.pair ||
                [
                  "Pause",
                  "Pitch",
                  "Blink",
                  "Quote",
                  "Repeat",
                  "Filler",
                ].includes(e.kind)
                  ? "lower"
                  : "")
              }
              style={{
                color: color[e.kind],
                left: (e.t / d.duration) * 100 + "%",
              }}
            />
          ))}
        <div className="playhead" style={{ left: pct + "%" }} />
        {hover && (
          <span
            className="tooltip"
            style={{
              left:
                Math.min(87, Math.max(13, (hover.t / d.duration) * 100)) + "%",
            }}
          >
            {time(hover.t)} · {hover.kind}
          </span>
        )}
      </div>
      <div className="legend flex flex-wrap">
        {[...labels, "Conflict", "Pause"].map((k) => (
          <button
            key={k}
            className={hide.includes(k) ? "off" : ""}
            onClick={() => toggle(k)}
          >
            <i style={{ background: color[k] }} />
            {k === "Conflict" ? "Then vs Now" : k}
          </button>
        ))}
      </div>
      {selected && !selected.claim && (
        <button className="note" onClick={() => seek(selected.t, true)}>
          <Play size={14} />
          {time(selected.t)} · {selected.text}
        </button>
      )}
    </section>
  );
}
