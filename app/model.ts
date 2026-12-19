export type Segment = {
  t: number;
  end: number;
  speaker: string;
  text: string;
  translation?: string;
  important?: boolean;
};
export const labels = [
  "Supported",
  "Contradicted",
  "Misleading",
  "Unverified",
] as const;
export type Verdict = (typeof labels)[number] | "Opinion";
export type Claim = Segment & {
  status: Verdict;
  reason: string;
  context: string;
  limits: string;
  sources: { title: string; date: string; evidence: string; url: string }[];
};
export type Pair = {
  left: Segment;
  right: Segment;
  previous: string;
  date: string;
  name: string;
  reason: string;
};
export type EventRow = {
  t: number;
  end: number;
  kind: string;
  text: string;
  claim?: Claim;
  pair?: Pair;
};
export type Summary = {
  id: string;
  demo?: boolean;
  name: string;
  date: string;
  duration: number;
  status: string;
};
export type Track = {
  rows: [number, string, ...number[]][];
  start: number;
  blinks: number[];
  base: number[];
  seconds: number;
  rate: number | null;
};
export type Recording = Summary & {
  job?: string;
  error?: string;
  width: number;
  height: number;
  fps: number;
  start?: number;
  tracks: Track[];
  edges: number[][];
  still?: boolean;
  segments: Segment[];
  claims: Claim[];
  comparisons: Pair[];
  compared?: string;
  transcriber?: string;
  model?: string;
  resume?: { offset?: number };
  audio: {
    hz?: number[];
    wave?: number[];
    db?: number[];
    spectrum?: number[][];
    activity?: number;
    base?: number;
    baseDB?: number;
    variation?: number;
    active?: number[];
    events?: EventRow[];
  };
  speech: { events: EventRow[]; wpm?: number };
};
const deployed = process.env.NEXT_PUBLIC_BANTAY_DEMO === "1";
export const connected =
  deployed &&
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).has("connect");
let session = "",
  view = "";
if (connected) {
  const hash = window.location.hash.slice(1);
  if (/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(hash)) {
    sessionStorage.setItem("bantay-device", hash);
    history.replaceState(null, "", location.pathname + location.search);
  }
  [session, view] = (sessionStorage.getItem("bantay-device") || ".").split(".");
}
export const downloadUrl = (url: string) =>
  connected ? url + (url.includes("?") ? "&" : "?") + "view=" + view : url;
export const hosted = deployed && !connected;
export const api = connected
  ? "http://127.0.0.1:8742/api"
  : hosted
    ? "/samples"
    : typeof window !== "undefined"
      ? "http://" + window.location.hostname + ":8741/api"
      : "http://127.0.0.1:8741/api";
export const media = (id: string) =>
  hosted ? api + "/" + id + ".mp4" : downloadUrl(api + "/media/" + id);
export const report = (id: string, track = 0) =>
  hosted
    ? api + "/" + id + ".pdf"
    : downloadUrl(api + "/case/" + id + "/report?track=" + track);
export const disclaimer =
  "AI-assisted analysis. Behavioral observations cannot establish deception. Evidence assessments should be independently verified.";
export const color: Record<string, string> = {
  Supported: "#36dca1",
  Contradicted: "#ff5d73",
  Misleading: "#ff953f",
  Unverified: "#f5cf54",
  Opinion: "#9ca8b8",
  Pause: "#899aba",
  Pitch: "#56b0ff",
  Conflict: "#b38aff",
  Repeat: "#e585fb",
  Quote: "#47e2ef",
  Filler: "#d4a3ff",
  Blink: "#6acced",
};
export const pad = (n: number) => String(n).padStart(2, "0");
export const time = (t = 0) =>
  pad(Math.floor(t / 60)) + ":" + pad(Math.floor(t % 60));
export const date = (s: string) =>
  s
    ? new Date(s + "T00:00:00").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Undated";
export async function request(path: string, body?: unknown, method = "POST") {
  if (hosted) {
    if (body !== undefined || !/^\/(library|case\/(demo|prior))$/.test(path))
      throw Error("Run BANTAY AI locally to use this feature.");
    path = path.replace("/case/", "/") + ".json";
  }
  const pairingHeaders: Record<string, string> = connected
    ? { "X-Bantay-Session": session }
    : {};
  const form = body instanceof FormData;
  const r = await fetch(
    api + path,
    body === undefined
      ? { cache: "no-store", headers: pairingHeaders }
      : {
          method,
          headers: {
            ...pairingHeaders,
            "X-Bantay": "1",
            ...(!form ? { "Content-Type": "application/json" } : {}),
          },
          body: form ? body : JSON.stringify(body),
        },
  );
  if (!r.ok) {
    const e = await r.json().catch(() => null);
    throw Error(
      typeof e?.detail === "string"
        ? e.detail
        : "Check the input and try again.",
    );
  }
  return r.json();
}
export function at(track: Track | undefined, t: number, still = false) {
  if (!track) return;
  const rows = track.rows;
  if (still) return rows[0];
  let l = 0,
    r = rows.length;
  while (l < r) {
    const mid = (l + r) >> 1;
    if (rows[mid][0] <= t) l = mid + 1;
    else r = mid;
  }
  return l > 0 && t - rows[l - 1][0] < 0.21 ? rows[l - 1] : undefined;
}
export function parseSubtitles(s: string): Segment[] {
  const seconds = (v: string) =>
    v
      .replace(",", ".")
      .split(":")
      .reduce((a, b) => 60 * a + Number(b), 0);
  return s
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .flatMap((block) => {
      const lines = block.split(/\r?\n/),
        i = lines.findIndex((x) => x.includes("-->"));
      if (i < 0) return [];
      const [t, end] = lines[i]
        .split(/\s*-->\s*/)
        .map((x) => seconds(x.split(" ")[0]));
      const text = lines
        .slice(i + 1)
        .join(" ")
        .replace(/<[^>]*>/g, "")
        .trim();
      const speaker = text.match(/^([^:]{1,40}):\s+/)?.[1];
      return [
        {
          t,
          end,
          text: speaker ? text.slice(speaker.length + 1).trim() : text,
          speaker: speaker || "Speaker 01",
        },
      ];
    });
}
