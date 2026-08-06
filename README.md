# Faceless Video Studio

A local, private clone of the "series auto-pilot" concept from faceless-reel-style
tools: define a topic once, and the app generates short narrated vertical videos
(voiceover + music + stock footage + animated captions) on a recurring schedule —
fully on your own machine, using only free tooling. Nothing is ever uploaded, posted,
or shared; everything stays in `faceless-video-studio-data/` next to this project.

## One-time setup

### 1. Install dependencies

```bash
npm install
```

### 2. Install and start Ollama (free, local script-writing AI)

Ollama was installed via winget during setup. Make sure it's running (the
installer sets it up as a background service / tray app on Windows — check
for the llama icon in your system tray). If it's not running, start it from
the Start menu ("Ollama").

Pull the recommended model (already done during setup, only needed once):

```bash
ollama pull llama3.1:8b
```

`llama3.1:8b` (~4.9GB) is the default — it follows the script instructions
(length, staying on the assigned fact) noticeably better than smaller models.
If your machine is low on RAM, `ollama pull llama3.2:3b` is a lighter/faster
fallback you can switch to in Settings, but expect shorter, less consistent
scripts.

### 3. Get a free Pexels API key (for background stock footage)

1. Go to https://www.pexels.com/api/ and sign up for a free account.
2. Copy your API key.
3. Paste it into this app's **Settings** page once it's running.

### 4. ffmpeg

Already installed via winget and on PATH (`ffmpeg`, `ffprobe`). No action
needed.

## Running the app

```bash
npm run dev
```

Open http://localhost:3000. It redirects to **Series**.

The scheduler only runs while this process (`npm run dev` / `npm start`) is
running — it ticks once a minute and generates videos for any series that's
due. Closing the terminal stops the auto-pilot.

## How it works

1. **Series** — define a topic/niche, a tone, a voice, how many videos to
   generate per run, and how often to run (in hours). A new series is due
   immediately so you see a video generate on first run.
2. On first use (and whenever it runs out), the series gets a **fact roster**:
   one Ollama call generates ~20 distinct, specific facts about the topic.
   Each video pops one unused fact off that list — this is what keeps a
   batch of videos from converging on the same "obvious" fact over and over.
3. Every minute, the built-in scheduler checks for due series and enqueues
   video jobs (one at a time, so ffmpeg/Ollama never run concurrently).
4. Each video job:
   - turns that video's assigned fact into a hook/body/CTA script (with a
     one-shot "expand" retry if the model returns something too short —
     under ~25s of speech performs badly on Shorts/TikTok)
   - synthesizes the narration with a free Microsoft Edge neural voice
     (slightly slowed rate for a more deliberate delivery), with word-level
     timestamps for captions
   - searches Pexels for matching vertical stock clips
   - synthesizes background ambience and whoosh/impact sound effects
     locally with ffmpeg the first time (cached after that — see below)
   - renders with ffmpeg: fast cuts every ~1.5-2.5s, bold animated
     center-screen captions (numbers highlighted), voice mixed over the
     ambience/SFX
5. Finished videos show up on the **Videos** page (and on the series' own
   page) with a preview player, download link, and delete button.

There is no auto-posting to any social platform — this only ever writes mp4
files to disk on your own machine.

### Custom Video (manual mode)

For a specific idea you already have written, skip the AI-generated series
flow entirely: go to **Videos → Create Custom Video**. You provide:

- **Script** — the exact narration, spoken word for word. Nothing is
  rewritten by AI.
- **Background media** — a plain-English description of the visuals you
  want (e.g. "close-up shots of Saturn's rings, slow orbiting camera"). Only
  this part goes through Ollama, to turn your description into concrete
  stock-footage search terms.
- **Voice** — same free Edge TTS voices as series use.

This creates a single one-off video — it's not scheduled, doesn't belong to
any series, and never touches your existing series or videos. Use "Run now"
/ this form as many times as you like; each submission just adds one more
video to the **Videos** page.

### Import from Gemini (Opal handoff)

For the "idea → script → video" pipeline driven by an external brainstorming
tool (e.g. an Opal/Gemini Gem): go to **Videos → Import from Gemini** and
paste whatever it produced — a bare hook, a full script, a scenario
description, any mix, in no fixed format. One local Ollama call:

- extracts or writes a title in the channel's house style ("Why X
  \[EXPLAINED\]")
- uses the source's narration word-for-word if it's already a complete
  90-120 word script, or expands a bare hook/mechanism into one (with the
  same length safety net as the auto-generated flow, so a short paste can't
  silently produce a sub-25-second video)
- derives a background-visuals description for stock-footage search

Like Custom Video, this creates a single one-off video that never touches
existing series or videos.

### About the background music/SFX

There's no free, key-free licensed music API, so background ambience and
whoosh/impact sounds are **procedurally synthesized locally with ffmpeg**
(detuned sine-wave pads, filtered noise bursts) — generated once and cached
in `faceless-video-studio-data/assets/`, reused for every video. It's
deliberately simple ambient texture, not a real score, but it's free, fully
license-clear, and beats silence.

## Settings

- **Pexels API key** — required for stock footage; free tier is generous.
- **Ollama host / model** — where your local Ollama server lives and which
  pulled model to use for scripts. `llama3.1:8b` is recommended.
- **Default voice** — fallback Edge TTS voice if a series doesn't override it.
- **Resolution** — output video size, default `1080x1920` (vertical).

## Troubleshooting

- A video stuck on **failed** shows its error message right on the video
  card — usually a missing/invalid Pexels key, or Ollama not running / model
  not pulled.
- If Ollama responses are slow, the first call after starting Ollama (or
  after switching models) loads the model into memory and can take a while;
  subsequent runs are faster.
- All app data (SQLite DB, rendered videos, cached BGM/SFX) lives in
  `faceless-video-studio-data/` — a sibling folder next to this project, kept
  out of Next.js's dev-server file watcher on purpose. Delete it to fully
  reset.
