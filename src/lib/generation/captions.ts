import fs from "node:fs/promises";
import { WordTiming } from "../types";

const ASS_HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,Arial,104,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,7,0,5,80,80,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

const YELLOW = "&H00FFFF&";
const WHITE = "&HFFFFFF&";
const POP_TAG = "{\\t(0,100,\\fscx118\\fscy118)\\t(100,180,\\fscx100\\fscy100)}";

function formatAssTime(seconds: number): string {
  const totalCentis = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(totalCentis / 360000);
  const m = Math.floor((totalCentis % 360000) / 6000);
  const s = Math.floor((totalCentis % 6000) / 100);
  const c = totalCentis % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

function sanitizeWord(word: string): string {
  return word.replace(/[{}\\]/g, "").replace(/\n/g, " ").toUpperCase();
}

function renderCueText(words: string[]): string {
  const body = words
    .map((w) => {
      const clean = sanitizeWord(w);
      return /\d/.test(clean) ? `{\\c${YELLOW}}${clean}{\\c${WHITE}}` : clean;
    })
    .join(" ");
  return `${POP_TAG}${body}`;
}

export async function buildCaptionsAss(
  words: WordTiming[],
  outPath: string,
  totalDuration: number,
  wordsPerCue = 2
): Promise<string> {
  const lines: string[] = [];

  for (let i = 0; i < words.length; i += wordsPerCue) {
    const chunk = words.slice(i, i + wordsPerCue);
    const start = chunk[0].startSeconds;
    const nextChunkStart = words[i + wordsPerCue]?.startSeconds;
    const last = chunk[chunk.length - 1];
    const end = Math.min(
      nextChunkStart ?? last.startSeconds + last.durationSeconds + 0.4,
      totalDuration
    );
    if (end <= start) continue;
    const text = renderCueText(chunk.map((w) => w.word));
    lines.push(
      `Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},Caption,,0,0,0,,${text}`
    );
  }

  await fs.writeFile(outPath, ASS_HEADER + lines.join("\n") + (lines.length ? "\n" : ""), "utf-8");
  return outPath;
}
