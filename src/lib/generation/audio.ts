import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import { ASSETS_DIR } from "../paths";

const execFileAsync = promisify(execFile);

export interface AmbientAssets {
  bgmPath: string;
  whooshPath: string;
  impactPath: string;
}

async function exists(p: string): Promise<boolean> {
  return fs
    .access(p)
    .then(() => true)
    .catch(() => false);
}

async function synthesizeBgmLoop(outPath: string): Promise<void> {
  // Three detuned low sine oscillators mixed into a slow-moving ambient pad —
  // no licensed music/SFX involved, fully synthesized and free to use.
  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=55:duration=60",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=82.41:duration=60",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=110:duration=60",
    "-filter_complex",
    "[0][1][2]amix=inputs=3:duration=longest:normalize=0,tremolo=f=0.15:d=0.4,lowpass=f=600,volume=0.5",
    "-ar",
    "48000",
    "-ac",
    "2",
    outPath,
  ]);
}

async function synthesizeWhoosh(outPath: string): Promise<void> {
  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "anoisesrc=d=0.4:c=pink:r=48000:a=0.6",
    "-af",
    "highpass=f=800,lowpass=f=5000,afade=t=in:st=0:d=0.05,afade=t=out:st=0.2:d=0.2,volume=0.8",
    outPath,
  ]);
}

async function synthesizeImpact(outPath: string): Promise<void> {
  await execFileAsync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=120:duration=0.6",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=45:duration=0.6",
    "-filter_complex",
    "[0][1]amix=inputs=2:duration=longest:normalize=0,afade=t=in:st=0:d=0.01,afade=t=out:st=0.15:d=0.45,volume=0.9",
    outPath,
  ]);
}

/**
 * Ensures the cached procedural BGM/SFX assets exist on disk, synthesizing
 * them once via ffmpeg lavfi sources if missing. Cheap no-op on every call
 * after the first.
 */
export async function ensureAmbientAssets(): Promise<AmbientAssets> {
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  const bgmPath = path.join(ASSETS_DIR, "bgm_loop.wav");
  const whooshPath = path.join(ASSETS_DIR, "whoosh.wav");
  const impactPath = path.join(ASSETS_DIR, "impact.wav");

  if (!(await exists(bgmPath))) await synthesizeBgmLoop(bgmPath);
  if (!(await exists(whooshPath))) await synthesizeWhoosh(whooshPath);
  if (!(await exists(impactPath))) await synthesizeImpact(impactPath);

  return { bgmPath, whooshPath, impactPath };
}
