import fs from "node:fs/promises";
import path from "node:path";
import { probeDuration } from "./ffprobe";
import { DATA_DIR } from "../paths";

interface PexelsVideoFile {
  link: string;
  width: number;
  height: number;
  file_type: string;
  quality: string;
}

interface PexelsVideo {
  duration: number;
  url: string;
  video_files: PexelsVideoFile[];
  // Undocumented: appears in some of Pexels' own example payloads but is
  // `[]` in every one of them (including their canonical Video Resource
  // example). Not part of the documented Video Resource field list. Typed
  // optional and checked defensively in isOffTopic() in case it's ever
  // populated for some clips — see the note above REQUIRED_SLUG_TERMS.
  tags?: string[];
}

interface PexelsSearchResponse {
  videos: PexelsVideo[];
}

export interface StockClip {
  filePath: string;
  duration: number;
}

// Pexels' /videos/search matches loosely on tags/title, and ambiguous space
// keywords ("station", "orbit", "globe"...) can return completely unrelated
// everyday footage — including real people (kids playing with toy planes,
// families outdoors) that no simple "off-topic" blacklist fully anticipates.
// A blacklist alone is a losing game against infinite unrelated stock, so the
// primary gate is a POSITIVE allowlist: the page slug must contain at least
// one explicit space/astronomy term, or the clip is rejected outright.
//
// Checked against Pexels' documented API shape (pexels.com/api/documentation
// /#videos-search): a video object only ever carries id/width/height/url
// (the slug used below)/image (a screenshot URL)/duration/user/video_files/
// video_pictures. There is no title, description, caption, or category field
// for videos to check instead — that only exists on Photos (`alt`). The
// undocumented `tags` field (see PexelsVideo above) is checked too, but it's
// `[]` in every example in Pexels' own docs, so the slug is effectively the
// only text signal this API gives us. See the note on isOffTopic() below for
// what that means for this filter's ceiling.
const REQUIRED_SLUG_TERMS = [
  "space",
  "planet",
  "star",
  "stars",
  "starry",
  "galaxy",
  "galactic",
  "nebula",
  "cosmos",
  "cosmic",
  "universe",
  "astronaut",
  "astronomy",
  "astronomical",
  "rocket",
  "satellite",
  "orbit",
  "orbiting",
  "moon",
  "lunar",
  "mars",
  "jupiter",
  "saturn",
  "venus",
  "mercury",
  "pluto",
  "asteroid",
  "comet",
  "meteor",
  "aurora",
  "telescope",
  "observatory",
  "nasa",
  "solar",
  "milky-way",
  "black-hole",
  "supernova",
  "interstellar",
  "spacecraft",
  "spaceship",
  "spacewalk",
];
// "sun" and bare "earth" were deliberately dropped from the list above: word-
// boundary matching (see matchesTerm) stops them matching *inside* other
// words, but as their OWN whole word they're still far too generic — "sun"
// alone passes any sunset/beach/crowd clip, "earth" alone passes gardening,
// hiking, "Earth Day" event footage, etc. "solar" and "planet" already cover
// the legitimate astronomy cases ("solar flare", "planet earth from space").

// Extra reject list for slugs that happen to contain a required term as a
// substring but are clearly mundane — or feature an ordinary human face/body
// (not a spacesuit) even if thematically framed as "space" (e.g. an
// eye-reflecting-a-galaxy stock clip). Astronaut/spacesuit footage is fine
// and won't match these terms. Kept small; the allowlist above does most of
// the work.
const OFF_TOPIC_SLUG_TERMS = [
  "toy",
  "kid",
  "kids",
  "child",
  "children",
  "boy",
  "girl",
  "teen",
  "teenager",
  "youngster",
  "playground",
  "office",
  "escalator",
  "eye-",
  "-eye",
  "human-eye",
  "face-close",
  "portrait",
  "make-up",
  "makeup",
  "model-",
  "-model",
  "fashion",
  "costume",
  "actor",
  "reenactment",
  "cosplay",
  "flag-",
  "-flag",
  "winter-coat",
  "hiking",
  "camping",
  "forest",
  "river",
  "waterfall",
  "beach",
  "gazing",
  "staring",
  "wonder",
  "amazed",
  "amazement",
  "dreamer",
  "dreaming",
  "looking-up",
  "silhouette-of-person",
  "silhouette-person",
  "watching-the-stars",
  // The single most persistent recurring miss across many rounds of testing:
  // a close-up of a human eye/visor with a planet or galaxy reflected in it.
  // Blanket-reject "reflection" and related optics/anatomy terms even though
  // this costs us some legitimate shots (e.g. "lake reflecting aurora") —
  // worth the trade given how often this exact trope slips through.
  "reflection",
  "reflecting",
  "prism",
  "iris",
  "pupil",
  "cornea",
  "visor",
  "helmet-close",
  "eyeball",
  "eyelash",
  "human-face",
  "macro-eye",
  "close-up-eye",
  "bokeh-eye",
  // Novelty/decor clips (e.g. someone standing on a galaxy-print rug/floor
  // projection) pass the allowlist on "galaxy"/"space" alone while showing a
  // real person's feet — not astronomy content by any reading.
  "sneaker",
  "sneakers",
  "shoe",
  "shoes",
  "footwear",
  "feet",
  "crowd",
  "parade",
  "festival",
  "airshow",
  "air-show",
];

// PERMANENT LIMITATION: this is a text pre-filter over the slug (+ tags,
// when populated) — it cannot see the actual footage. A clip can be visually
// a human-eye/galaxy-reflection close-up, or anything else, without its slug
// or tags ever containing a literal match for these terms, and no amount of
// blacklist tuning fixes that blind spot. Pexels' API gives no richer
// per-video text (no title/description/category — see the note above
// REQUIRED_SLUG_TERMS), so closing this gap for real would mean running each
// candidate's `image`/`video_pictures` preview frame through an
// image-classification/vision model before download — a fundamentally
// different, per-clip-inference mechanism, not a bigger word list. Nothing
// in this codebase does that today (script.ts's only model call is a local
// text-only Ollama prompt). Treat this function as a cheap, incomplete
// pre-filter, not a guarantee.
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Bare single words (no hyphen, e.g. "sun", "star") need a whole-word match —
// plain .includes() let "sun" match inside "sunset", "star" inside "restart",
// silently admitting completely mundane clips. Terms that already carry a
// literal hyphen (e.g. "eye-", "milky-way") don't have this problem — a
// hyphen can't appear mid-word in normal English, so a substring check on
// those is already unambiguous, and forcing \b onto a trailing "-" would
// actually break the intended match (see git history if this needs revisiting).
function matchesTerm(haystack: string, term: string): boolean {
  if (term.includes("-")) {
    return haystack.includes(term);
  }
  return new RegExp(`\\b${escapeRegExp(term)}\\b`).test(haystack);
}

function isOffTopic(video: PexelsVideo): boolean {
  const slug = video.url.toLowerCase();
  const tagText = (video.tags ?? []).join(" ").toLowerCase();
  const haystack = `${slug} ${tagText}`;
  const hasSpaceContext = REQUIRED_SLUG_TERMS.some((term) => matchesTerm(haystack, term));
  if (!hasSpaceContext) return true;
  return OFF_TOPIC_SLUG_TERMS.some((term) => matchesTerm(haystack, term));
}

function pickBestFile(files: PexelsVideoFile[]): PexelsVideoFile | undefined {
  const mp4s = files.filter((f) => f.file_type === "video/mp4");
  if (mp4s.length === 0) return undefined;
  const portrait = mp4s.filter((f) => f.height >= f.width);
  const pool = portrait.length > 0 ? portrait : mp4s;
  return [...pool].sort(
    (a, b) => Math.abs(1920 - a.height) - Math.abs(1920 - b.height)
  )[0];
}

async function downloadFile(url: string, dest: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download stock clip (${res.status})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(dest, buffer);
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Videos on similar topics generate similar (often identical) search
// keywords, and Pexels' search ranking is stable — so without this, every
// video on a given topic redraws from the same small set of top hits, and
// looks like a rerun of the last one. This file remembers recently-downloaded
// clip links across ALL videos so fetchStockClips can deprioritize them and
// dig for fresh results instead. Capped and FIFO-trimmed so an old clip
// eventually becomes eligible again once enough newer videos have used others.
const RECENTLY_USED_CLIPS_PATH = path.join(DATA_DIR, "recently_used_clips.json");
const RECENTLY_USED_CAP = 500;

async function loadRecentlyUsedLinks(): Promise<Set<string>> {
  try {
    const raw = await fs.readFile(RECENTLY_USED_CLIPS_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

async function recordUsedLinks(newLinks: Set<string>): Promise<void> {
  const existing = await loadRecentlyUsedLinks();
  const merged = [...existing, ...newLinks];
  const trimmed = merged.slice(Math.max(0, merged.length - RECENTLY_USED_CAP));
  await fs.mkdir(path.dirname(RECENTLY_USED_CLIPS_PATH), { recursive: true });
  await fs.writeFile(RECENTLY_USED_CLIPS_PATH, JSON.stringify(trimmed), "utf-8").catch(() => {});
}

// Casts a wide net (per_page=80, Pexels' max) across every keyword/page
// combination, keeping every on-topic candidate rather than stopping at the
// first handful — a small `per_page` was the main reason the old
// implementation ran out of unique clips so quickly on narrower topics.
async function collectCandidates(
  keywords: string[],
  minClipDurationSeconds: number,
  apiKey: string
): Promise<PexelsVideo[]> {
  const seenLinks = new Set<string>();
  const candidates: PexelsVideo[] = [];
  const maxAttempts = keywords.length * 3;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const keyword = keywords[attempt % keywords.length];
    const page = Math.floor(attempt / keywords.length) + 1;

    const res = await fetch(
      `https://api.pexels.com/videos/search?query=${encodeURIComponent(
        keyword
      )}&orientation=portrait&per_page=80&page=${page}`,
      { headers: { Authorization: apiKey } }
    );

    if (res.status === 401 || res.status === 403) {
      throw new Error("Pexels API key was rejected. Check the key in Settings.");
    }
    if (!res.ok) continue;

    const data = (await res.json()) as PexelsSearchResponse;
    if (!data.videos || data.videos.length === 0) continue;

    for (const video of data.videos) {
      if (video.duration && video.duration < minClipDurationSeconds) continue;
      if (isOffTopic(video)) continue;
      const file = pickBestFile(video.video_files);
      if (!file || seenLinks.has(file.link)) continue;
      seenLinks.add(file.link);
      candidates.push(video);
    }
  }

  return candidates;
}

/**
 * Fetches at least `minClipCount` distinct vertical stock clips, each long
 * enough (>= minClipDurationSeconds) to be safely trimmed to a short fast cut.
 * Prefers clips not recently used by other videos (see RECENTLY_USED_CLIPS_PATH)
 * so a run of videos on similar topics doesn't end up reusing the same footage.
 */
export async function fetchStockClips(
  keywords: string[],
  minClipCount: number,
  minClipDurationSeconds: number,
  apiKey: string,
  outDir: string
): Promise<StockClip[]> {
  if (!apiKey) {
    throw new Error("Pexels API key is not set. Add it on the Settings page.");
  }
  await fs.mkdir(outDir, { recursive: true });

  const candidates = await collectCandidates(keywords, minClipDurationSeconds, apiKey);
  if (candidates.length === 0) {
    throw new Error(
      `Could not fetch any stock footage from Pexels for keywords: ${keywords.join(", ")}`
    );
  }

  const recentlyUsed = await loadRecentlyUsedLinks();
  const fresh: PexelsVideo[] = [];
  const reused: PexelsVideo[] = [];
  for (const video of candidates) {
    const file = pickBestFile(video.video_files);
    if (!file) continue;
    (recentlyUsed.has(file.link) ? reused : fresh).push(video);
  }
  // Never-used-before clips first (shuffled so runs on the same topic don't
  // even pick them in the same order); only dip into recently-used ones if
  // the topic doesn't have enough fresh matches.
  const ordered = [...shuffle(fresh), ...shuffle(reused)];

  const clips: StockClip[] = [];
  const usedThisVideo = new Set<string>();
  for (const video of ordered) {
    if (clips.length >= minClipCount) break;
    const file = pickBestFile(video.video_files);
    if (!file || usedThisVideo.has(file.link)) continue;
    const dest = path.join(outDir, `clip_${clips.length}.mp4`);
    try {
      await downloadFile(file.link, dest);
    } catch {
      continue;
    }
    const duration = video.duration && video.duration > 0 ? video.duration : await probeDuration(dest);
    if (duration < minClipDurationSeconds) continue;
    usedThisVideo.add(file.link);
    clips.push({ filePath: dest, duration });
  }

  if (clips.length === 0) {
    throw new Error(
      `Could not download any stock footage from Pexels for keywords: ${keywords.join(", ")}`
    );
  }

  // Still short on a genuinely narrow topic — cycle the clips we do have,
  // but reshuffle on every lap so repeats land at irregular intervals
  // instead of a fixed "every N cuts" pattern.
  if (clips.length < minClipCount) {
    const uniqueClips = [...clips];
    let pool = shuffle(uniqueClips);
    let idx = 0;
    while (clips.length < minClipCount) {
      if (idx >= pool.length) {
        pool = shuffle(uniqueClips);
        idx = 0;
      }
      clips.push(pool[idx]);
      idx++;
    }
  }

  await recordUsedLinks(usedThisVideo);

  return clips;
}
