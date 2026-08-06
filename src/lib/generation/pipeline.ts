import path from "node:path";
import fs from "node:fs/promises";
import { getSeriesById, getSettings, getVideoById, updateSeries, updateVideo } from "../db";
import { MechanismBeat, Series } from "../types";
import { generateFactRoster, generateKeywordsFromDescription, generateScript } from "./script";
import { synthesizeSpeech } from "./tts";
import { buildCaptionsAss } from "./captions";
import { fetchStockClips } from "./stock";
import { renderVideo, RenderClip } from "./render";
import { renderDiagramClip } from "./diagram";
import { locateSentenceWindow } from "./mechanism";
import { probeDuration } from "./ffprobe";
import { ensureAmbientAssets } from "./audio";
import { OUTPUT_ROOT, WORK_ROOT, STUDIO_ROOT } from "../paths";

const MIN_CLIP_DURATION_SECONDS = 2.5;
const CUT_LOWER_BOUND_SECONDS = 1.5;
const MIN_CUT_SECONDS = 1.5;
const MAX_CUT_SECONDS = 2.5;
const ROSTER_BATCH_SIZE = 20;

// Generates a sequence of randomized 1.5-2.5s cut durations summing to
// approximately `totalSeconds` — the same per-clip pacing render.ts uses by
// default, but computed ahead of time here so a diagram clip can be spliced
// in at an exact position between two stock-footage stretches. The final
// cut absorbs whatever remains (floored so it's never a jarring sliver);
// render.ts's own trim-to-exact-duration step absorbs any small overshoot.
function buildRandomizedCutDurations(totalSeconds: number): number[] {
  const durations: number[] = [];
  let remaining = totalSeconds;
  while (remaining > 0.05) {
    const cut = MIN_CUT_SECONDS + Math.random() * (MAX_CUT_SECONDS - MIN_CUT_SECONDS);
    if (remaining - cut < MIN_CUT_SECONDS * 0.6) {
      durations.push(Math.max(0.8, remaining));
      remaining = 0;
    } else {
      durations.push(cut);
      remaining -= cut;
    }
  }
  return durations;
}

/**
 * Pops the next unused fact off this series' pre-generated fact roster,
 * refilling the roster (one Ollama call for many distinct facts) if it's
 * empty. This is what actually prevents duplicate content across a batch —
 * far more reliable than asking the model to avoid repeating itself across
 * many separate later calls.
 */
async function claimNextFact(
  series: Series,
  ollamaConfig: { host: string; model: string }
): Promise<string> {
  const fresh = getSeriesById(series.id) ?? series;
  let roster: string[] = fresh.fact_roster ? JSON.parse(fresh.fact_roster) : [];

  if (roster.length === 0) {
    roster = await generateFactRoster(fresh.topic, ollamaConfig, ROSTER_BATCH_SIZE);
  }

  const [fact, ...rest] = roster;
  updateSeries(fresh.id, { fact_roster: JSON.stringify(rest) });
  return fact;
}

/**
 * Shared back half of the pipeline (TTS -> captions -> stock footage ->
 * render) used by both the auto-generated series flow and the custom
 * (user-scripted) flow — everything after a narration + scene keywords
 * already exist.
 */
async function renderNarrationToVideo(params: {
  videoId: string;
  narration: string;
  voice: string;
  sceneKeywords: string[];
  outDir: string;
  mechanismBeat?: MechanismBeat;
}): Promise<void> {
  const { videoId, narration, voice, sceneKeywords, outDir, mechanismBeat } = params;
  const workDir = path.join(WORK_ROOT, videoId);
  const settings = getSettings();

  const { audioPath, words } = await synthesizeSpeech(narration, voice, workDir);
  const durationSeconds = await probeDuration(audioPath);

  const assPath = path.join(workDir, "captions.ass");
  await buildCaptionsAss(words, assPath, durationSeconds);

  const ambient = await ensureAmbientAssets();

  // If the script identified a mechanism sentence with a clean diagram
  // archetype, and we can confidently find when it's actually spoken, splice
  // a labeled diagram clip in at that exact spot instead of stock footage —
  // stock footage still covers everything before/after it. Any failure here
  // (no beat, "none" type, or the sentence can't be located) just falls back
  // to today's all-stock-footage render.
  const window =
    mechanismBeat && mechanismBeat.diagramType !== "none"
      ? locateSentenceWindow(narration, mechanismBeat.sentence, words)
      : null;

  let renderClips: RenderClip[];
  if (window && mechanismBeat) {
    const diagramDuration = window.endSeconds - window.startSeconds;
    const beforeDuration = window.startSeconds;
    const afterDuration = durationSeconds - window.endSeconds;

    const beforeCuts = beforeDuration > 0.3 ? buildRandomizedCutDurations(beforeDuration) : [];
    const afterCuts = afterDuration > 0.3 ? buildRandomizedCutDurations(afterDuration) : [];
    const stockClipCount = beforeCuts.length + afterCuts.length;

    // The mechanism sentence can span nearly the whole narration, leaving no
    // stock-footage segment at all — skip the fetch entirely rather than
    // asking for 0 clips (which fetchStockClips treats as "found nothing").
    const stockClips =
      stockClipCount > 0
        ? await fetchStockClips(
            sceneKeywords,
            stockClipCount,
            MIN_CLIP_DURATION_SECONDS,
            settings.pexels_api_key,
            path.join(workDir, "clips")
          )
        : [];

    const diagramPath = path.join(workDir, "diagram.mp4");
    await renderDiagramClip(
      mechanismBeat.diagramType,
      mechanismBeat.labels,
      diagramDuration,
      settings.resolution,
      diagramPath
    );

    let cursor = 0;
    const beforeClips: RenderClip[] = beforeCuts.map((d) => ({
      filePath: stockClips[cursor++].filePath,
      forcedDurationSeconds: d,
    }));
    const afterClips: RenderClip[] = afterCuts.map((d) => ({
      filePath: stockClips[cursor++].filePath,
      forcedDurationSeconds: d,
    }));

    renderClips = [
      ...beforeClips,
      { filePath: diagramPath, forcedDurationSeconds: diagramDuration },
      ...afterClips,
    ];
  } else {
    const clipCount = Math.ceil(durationSeconds / CUT_LOWER_BOUND_SECONDS) + 2;
    const clips = await fetchStockClips(
      sceneKeywords,
      clipCount,
      MIN_CLIP_DURATION_SECONDS,
      settings.pexels_api_key,
      path.join(workDir, "clips")
    );
    renderClips = clips.map((c) => ({ filePath: c.filePath }));
  }

  await fs.mkdir(outDir, { recursive: true });
  const outputPath = path.join(outDir, `${videoId}.mp4`);
  const thumbnailPath = path.join(outDir, `${videoId}.jpg`);

  await renderVideo({
    clips: renderClips,
    audioPath,
    assPath,
    durationSeconds,
    outputPath,
    thumbnailPath,
    resolution: settings.resolution,
    bgmPath: ambient.bgmPath,
    whooshPath: ambient.whooshPath,
    impactPath: ambient.impactPath,
  });

  updateVideo(videoId, {
    status: "done",
    file_path: path.relative(STUDIO_ROOT, outputPath),
    thumbnail_path: path.relative(STUDIO_ROOT, thumbnailPath),
    duration_seconds: durationSeconds,
    error: null,
  });
}

export async function generateVideoForSeries(series: Series, videoId: string): Promise<void> {
  const workDir = path.join(WORK_ROOT, videoId);
  await fs.mkdir(workDir, { recursive: true });

  try {
    updateVideo(videoId, { status: "processing", error: null });
    const settings = getSettings();
    const ollamaConfig = { host: settings.ollama_host, model: settings.ollama_model };

    const fact = await claimNextFact(series, ollamaConfig);
    const script = await generateScript(fact, series.style, ollamaConfig);
    updateVideo(videoId, { title: script.title, script: script.narration });

    await renderNarrationToVideo({
      videoId,
      narration: script.narration,
      voice: series.voice || settings.default_voice,
      sceneKeywords: script.sceneKeywords,
      outDir: path.join(OUTPUT_ROOT, series.id),
      mechanismBeat: script.mechanismBeat,
    });
  } catch (err) {
    updateVideo(videoId, {
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Custom videos skip AI script generation entirely — the narration is
 * exactly what the user typed. Only the background-visual keywords are
 * derived (from the user's plain-English description of what they want to
 * see), reusing the same stock-footage safety rules as the auto flow.
 */
export async function generateCustomVideo(videoId: string): Promise<void> {
  const workDir = path.join(WORK_ROOT, videoId);
  await fs.mkdir(workDir, { recursive: true });

  try {
    const video = getVideoById(videoId);
    if (!video) return;
    if (!video.script || !video.script.trim()) {
      throw new Error("No script was provided for this video.");
    }

    updateVideo(videoId, { status: "processing", error: null });
    const settings = getSettings();
    const ollamaConfig = { host: settings.ollama_host, model: settings.ollama_model };

    const sceneKeywords = await generateKeywordsFromDescription(
      video.scene_description?.trim() || video.script,
      ollamaConfig
    );

    // Only present for videos imported via the Gemini/Opal handoff — a
    // hand-typed Custom Video never had an LLM pass classify a mechanism
    // beat, so this is undefined there and the render falls back to
    // all-stock-footage exactly as before.
    let mechanismBeat: MechanismBeat | undefined;
    if (video.mechanism_beat) {
      try {
        mechanismBeat = JSON.parse(video.mechanism_beat) as MechanismBeat;
      } catch {
        mechanismBeat = undefined;
      }
    }

    await renderNarrationToVideo({
      videoId,
      narration: video.script,
      voice: video.voice || settings.default_voice,
      sceneKeywords,
      outDir: path.join(OUTPUT_ROOT, "custom"),
      mechanismBeat,
    });
  } catch (err) {
    updateVideo(videoId, {
      status: "failed",
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
