import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { DiagramType } from "../types";

const execFileAsync = promisify(execFile);

const BG_COLOR = "0x0b0f1a";
const BOX_COLOR = "0x1c2a4a";
const BOX_BORDER = "0x5ec9ff";
const DOT_COLOR = "0x5ec9ff";
const TEXT_COLOR = "0xf2f6ff";
const FONT_BOLD = "C:/Windows/Fonts/arialbd.ttf";

// drawtext/libfreetype is a different font-resolution path than the ASS
// captions (libass) — an explicit fontfile= works regardless of whether this
// ffmpeg build has fontconfig support, so don't rely on a bare font name.
function escapeFfmpegArg(p: string): string {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:");
}

function sanitizeLabel(label: string): string {
  return label.replace(/['\\:%]/g, "").slice(0, 24);
}

function drawBox(x: number, y: number, w: number, h: number, fill = true): string {
  const color = fill ? `${BOX_COLOR}@0.85` : `${BOX_BORDER}@0.9`;
  return `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${color}:thickness=${fill ? "fill" : 4}`;
}

function drawLabel(text: string, cx: number, y: number, size = 46): string {
  const safe = sanitizeLabel(text).toUpperCase();
  return (
    `drawtext=fontfile='${escapeFfmpegArg(FONT_BOLD)}':text='${safe}':` +
    `fontsize=${size}:fontcolor=${TEXT_COLOR}:x=${cx}-text_w/2:y=${y}:` +
    `borderw=3:bordercolor=${BG_COLOR}`
  );
}

function labelAt(labels: string[], i: number, fallback: string): string {
  return labels[i]?.trim() || fallback;
}

const W = 1080;
const H = 1920;
const CX = W / 2;
const CY = 960;

function buildFlowFilters(labels: string[], periodSeconds: number): string[] {
  const boxW = 300;
  const boxH = 140;
  const leftX = 110;
  const rightX = W - 110 - boxW;
  const boxY = CY - boxH / 2;
  const dotSize = 46;
  const gapStart = leftX + boxW;
  const gapEnd = rightX;
  const dotY = CY - dotSize / 2;

  return [
    drawBox(leftX, boxY, boxW, boxH),
    drawBox(leftX, boxY, boxW, boxH, false),
    drawBox(rightX, boxY, boxW, boxH),
    drawBox(rightX, boxY, boxW, boxH, false),
    `drawbox=x='${gapStart}+(${gapEnd}-${gapStart}-${dotSize})*mod(t/${periodSeconds},1)':` +
      `y=${dotY}:w=${dotSize}:h=${dotSize}:color=${DOT_COLOR}@0.95:thickness=fill`,
    drawLabel(labelAt(labels, 0, "SOURCE"), leftX + boxW / 2, boxY + boxH / 2 - 23),
    drawLabel(labelAt(labels, 1, "RESULT"), rightX + boxW / 2, boxY + boxH / 2 - 23),
  ];
}

function buildOrbitFilters(labels: string[], periodSeconds: number): string[] {
  const centerSize = 220;
  const centerX = CX - centerSize / 2;
  const centerY = CY - centerSize / 2;
  const dotSize = 40;
  const radiusX = 340;
  const radiusY = 150;

  return [
    drawBox(centerX, centerY, centerSize, centerSize),
    drawBox(centerX, centerY, centerSize, centerSize, false),
    `drawbox=x='${CX}+${radiusX}*cos(2*PI*t/${periodSeconds})-${dotSize / 2}':` +
      `y='${CY}+${radiusY}*sin(2*PI*t/${periodSeconds})-${dotSize / 2}':` +
      `w=${dotSize}:h=${dotSize}:color=${DOT_COLOR}@0.95:thickness=fill`,
    drawLabel(labelAt(labels, 0, "CENTER"), CX, centerY + centerSize / 2 - 23),
    drawLabel(labelAt(labels, 1, "ORBITING"), CX, centerY - centerSize / 2 - 30, 40),
  ];
}

function buildLayersFilters(labels: string[]): string[] {
  const count = Math.max(2, Math.min(3, labels.length || 2));
  const bandW = 780;
  const bandH = 130;
  const gap = 26;
  const totalH = count * bandH + (count - 1) * gap;
  const startY = CY - totalH / 2;
  const x = CX - bandW / 2;

  const filters: string[] = [];
  for (let i = 0; i < count; i++) {
    const y = startY + i * (bandH + gap);
    filters.push(drawBox(x, y, bandW, bandH));
    filters.push(drawBox(x, y, bandW, bandH, false));
    filters.push(drawLabel(labelAt(labels, i, `LAYER ${i + 1}`), CX, y + bandH / 2 - 23));
  }
  return filters;
}

/**
 * Renders a short, deliberately crude/schematic looping diagram clip (dark
 * background, boxes, one animated element, bold labels) using only ffmpeg
 * lavfi + drawbox/drawtext — no external image/canvas library, no network
 * calls. Used to illustrate the specific mechanism sentence of a script
 * instead of unrelated stock footage for that stretch of the video.
 */
export async function renderDiagramClip(
  type: Exclude<DiagramType, "none">,
  labels: string[],
  durationSeconds: number,
  resolution: string,
  outPath: string
): Promise<void> {
  const [width, height] = resolution.split("x").map(Number);
  await fs.mkdir(path.dirname(outPath), { recursive: true });

  const periodSeconds = Math.max(1.2, Math.min(durationSeconds, 2.5));
  const filters =
    type === "flow"
      ? buildFlowFilters(labels, periodSeconds)
      : type === "orbit"
        ? buildOrbitFilters(labels, periodSeconds)
        : buildLayersFilters(labels);

  const vf = [...filters, "format=yuv420p"].join(",");

  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=${BG_COLOR}:s=${width}x${height}:d=${durationSeconds.toFixed(3)}:r=30`,
    "-vf",
    vf,
    "-t",
    durationSeconds.toFixed(3),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "20",
    outPath,
  ]);
}
