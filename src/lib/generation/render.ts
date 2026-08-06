import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";

const execFileAsync = promisify(execFile);

const MIN_CUT_SECONDS = 1.5;
const MAX_CUT_SECONDS = 2.5;
const MAX_WHOOSHES = 14;
const SECONDS_PER_WHOOSH = 4;

function escapeFfmpegPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:");
}

export interface RenderClip {
  filePath: string;
  // When set, this clip's on-screen duration is pinned instead of getting
  // the usual randomized 1.5-2.5s fast cut — used for a diagram overlay clip
  // that must align exactly with a specific spoken sentence's timing.
  forcedDurationSeconds?: number;
}

export interface RenderInput {
  clips: RenderClip[];
  audioPath: string;
  assPath: string;
  durationSeconds: number;
  outputPath: string;
  thumbnailPath: string;
  resolution: string; // e.g. "1080x1920"
  bgmPath: string;
  whooshPath: string;
  impactPath: string;
}

export async function renderVideo(input: RenderInput): Promise<void> {
  const [width, height] = input.resolution.split("x").map(Number);
  await fs.mkdir(path.dirname(input.outputPath), { recursive: true });

  const n = input.clips.length;

  // Randomize each clip's on-screen duration so cuts happen every ~1.5-2.5s
  // instead of running each stock clip's full (much longer) native length —
  // unless a clip pins its own duration (e.g. a diagram overlay that must
  // align exactly with a spoken sentence).
  const cutDurations = input.clips.map(
    (c) => c.forcedDurationSeconds ?? MIN_CUT_SECONDS + Math.random() * (MAX_CUT_SECONDS - MIN_CUT_SECONDS)
  );
  const cutBoundaries: number[] = [];
  let cumulative = 0;
  for (const cut of cutDurations) {
    cumulative += cut;
    cutBoundaries.push(cumulative);
  }
  // Spread whooshes evenly across the *entire* runtime (not just the first
  // few cuts) — roughly one every ~4s, capped for very long videos.
  const candidateBoundaries = cutBoundaries.slice(0, -1);
  const desiredWhooshCount = Math.min(
    MAX_WHOOSHES,
    Math.max(1, Math.round(input.durationSeconds / SECONDS_PER_WHOOSH))
  );
  const whooshTimes: number[] = [];
  if (candidateBoundaries.length > 0 && desiredWhooshCount > 0) {
    const step = candidateBoundaries.length / desiredWhooshCount;
    for (let i = 0; i < desiredWhooshCount; i++) {
      const idx = Math.min(candidateBoundaries.length - 1, Math.floor((i + 0.5) * step));
      whooshTimes.push(candidateBoundaries[idx]);
    }
  }

  const args: string[] = [];
  for (const clip of input.clips) {
    args.push("-i", clip.filePath);
  }
  args.push("-i", input.audioPath); // N
  const voiceIdx = n;
  args.push("-stream_loop", "-1", "-t", input.durationSeconds.toFixed(3), "-i", input.bgmPath); // N+1
  const bgmIdx = n + 1;
  args.push("-i", input.whooshPath); // N+2
  const whooshIdx = n + 2;
  args.push("-i", input.impactPath); // N+3
  const impactIdx = n + 3;

  const perClipFilters = input.clips
    .map(
      (_, i) =>
        `[${i}:v]trim=duration=${cutDurations[i].toFixed(3)},setpts=PTS-STARTPTS,` +
        `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=30,format=yuv420p[v${i}]`
    )
    .join(";");
  const concatInputs = input.clips.map((_, i) => `[v${i}]`).join("");

  const videoGraph =
    `${perClipFilters};` +
    `${concatInputs}concat=n=${n}:v=1:a=0[vcat];` +
    `[vcat]trim=duration=${input.durationSeconds.toFixed(3)},setpts=PTS-STARTPTS[vtrim];` +
    `[vtrim]subtitles='${escapeFfmpegPath(input.assPath)}'[vout]`;

  const whooshLabels: string[] = [];
  const whooshGraphParts = whooshTimes.map((t, i) => {
    const label = `w${i}`;
    whooshLabels.push(label);
    const ms = Math.round(t * 1000);
    return `[${whooshIdx}:a]adelay=${ms}|${ms},volume=1.0[${label}]`;
  });

  const mixInputs = ["[va]", "[bgma]", "[impactd]", ...whooshLabels.map((l) => `[${l}]`)].join("");
  const audioStatements = [
    `[${voiceIdx}:a]volume=1.0[va]`,
    `[${bgmIdx}:a]volume=0.35[bgma]`,
    `[${impactIdx}:a]adelay=0|0,volume=1.0[impactd]`,
    ...whooshGraphParts,
    `${mixInputs}amix=inputs=${3 + whooshLabels.length}:duration=first:normalize=0[amixed]`,
    `[amixed]alimiter=limit=0.95[aout]`,
  ];
  const audioGraph = audioStatements.join(";");

  const filterComplex = `${videoGraph};${audioGraph}`;

  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "20",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-t",
    input.durationSeconds.toFixed(3),
    "-movflags",
    "+faststart",
    "-y",
    input.outputPath
  );

  await execFileAsync("ffmpeg", args, { maxBuffer: 1024 * 1024 * 64 });

  await execFileAsync("ffmpeg", [
    "-y",
    "-i",
    input.outputPath,
    "-ss",
    "00:00:00.5",
    "-vframes",
    "1",
    input.thumbnailPath,
  ]);
}
