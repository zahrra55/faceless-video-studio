import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function decodeDuration(filePath: string): Promise<number> {
  // Some containers (notably the streamed WebM/Opus files msedge-tts writes)
  // omit a Duration element, so ffprobe's format=duration comes back N/A.
  // Fully decoding and reading ffmpeg's own last progress timestamp gives
  // the true media length in that case.
  const { stderr } = await execFileAsync(
    "ffmpeg",
    ["-v", "info", "-i", filePath, "-f", "null", "-"],
    { maxBuffer: 1024 * 1024 * 16 }
  ).catch((err) => err as { stderr: string });

  const matches = [...stderr.matchAll(/time=(\d+):(\d+):(\d+\.\d+)/g)];
  const last = matches[matches.length - 1];
  if (!last) {
    throw new Error(`Could not determine media duration of ${filePath}`);
  }
  const [, h, m, s] = last;
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

export async function probeDuration(filePath: string): Promise<number> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    filePath,
  ]);
  const seconds = parseFloat(stdout.trim());
  if (!Number.isNaN(seconds) && seconds > 0) {
    return seconds;
  }
  return decodeDuration(filePath);
}
