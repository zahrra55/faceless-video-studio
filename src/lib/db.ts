import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { AppSettings, DEFAULT_SETTINGS, MechanismBeat, Series, Video } from "./types";
import { DATA_DIR } from "./paths";

fs.mkdirSync(DATA_DIR, { recursive: true });
const dbPath = path.join(DATA_DIR, "app.db");

declare global {
  // eslint-disable-next-line no-var
  var __fvsDb: DatabaseSync | undefined;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS series (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      topic TEXT NOT NULL,
      style TEXT NOT NULL,
      voice TEXT NOT NULL,
      videos_per_run INTEGER NOT NULL DEFAULT 1,
      interval_hours REAL NOT NULL DEFAULT 24,
      status TEXT NOT NULL DEFAULT 'active',
      next_run_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      fact_roster TEXT
    );

    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      series_id TEXT REFERENCES series(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'queued',
      title TEXT,
      script TEXT,
      file_path TEXT,
      thumbnail_path TEXT,
      duration_seconds REAL,
      error TEXT,
      voice TEXT,
      scene_description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  try {
    db.exec("ALTER TABLE series ADD COLUMN fact_roster TEXT");
  } catch {
    // already present
  }

  // Standalone "custom" videos (user-supplied script, not tied to a series)
  // need series_id to be nullable. Existing databases were created with a
  // NOT NULL constraint, which SQLite can't alter in place — rebuild the
  // table, preserving all rows, only when that's still the case.
  const videoCols = db.prepare("PRAGMA table_info(videos)").all() as {
    name: string;
    notnull: number;
  }[];
  const seriesIdCol = videoCols.find((c) => c.name === "series_id");
  if (seriesIdCol && seriesIdCol.notnull === 1) {
    db.exec(`
      CREATE TABLE videos_new (
        id TEXT PRIMARY KEY,
        series_id TEXT REFERENCES series(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'queued',
        title TEXT,
        script TEXT,
        file_path TEXT,
        thumbnail_path TEXT,
        duration_seconds REAL,
        error TEXT,
        voice TEXT,
        scene_description TEXT,
        mechanism_beat TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO videos_new (id, series_id, status, title, script, file_path, thumbnail_path, duration_seconds, error, created_at, updated_at)
      SELECT id, series_id, status, title, script, file_path, thumbnail_path, duration_seconds, error, created_at, updated_at FROM videos;
      DROP TABLE videos;
      ALTER TABLE videos_new RENAME TO videos;
    `);
  } else {
    try {
      db.exec("ALTER TABLE videos ADD COLUMN voice TEXT");
    } catch {
      // already present
    }
    try {
      db.exec("ALTER TABLE videos ADD COLUMN scene_description TEXT");
    } catch {
      // already present
    }
    try {
      db.exec("ALTER TABLE videos ADD COLUMN mechanism_beat TEXT");
    } catch {
      // already present
    }
  }
}

export function getDb(): DatabaseSync {
  if (!globalThis.__fvsDb) {
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    migrate(db);
    globalThis.__fvsDb = db;
  }
  return globalThis.__fvsDb;
}

function nowIso(): string {
  return new Date().toISOString();
}

export function newId(): string {
  return crypto.randomUUID();
}

// --- Settings ---

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare("SELECT key, value FROM settings").all() as {
    key: string;
    value: string;
  }[];
  const map: Record<string, string> = {};
  for (const row of rows) map[row.key] = row.value;
  return { ...DEFAULT_SETTINGS, ...map } as AppSettings;
}

export function saveSettings(partial: Partial<AppSettings>) {
  const db = getDb();
  const stmt = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  );
  for (const [key, value] of Object.entries(partial)) {
    if (value === undefined) continue;
    stmt.run(key, String(value));
  }
}

// --- Series ---

export interface CreateSeriesInput {
  name: string;
  topic: string;
  style: string;
  voice: string;
  videos_per_run: number;
  interval_hours: number;
}

export function createSeries(input: CreateSeriesInput): Series {
  const db = getDb();
  const id = newId();
  const created_at = nowIso();
  const next_run_at = created_at; // due immediately so the first run can happen ASAP
  db.prepare(
    `INSERT INTO series (id, name, topic, style, voice, videos_per_run, interval_hours, status, next_run_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
  ).run(
    id,
    input.name,
    input.topic,
    input.style,
    input.voice,
    input.videos_per_run,
    input.interval_hours,
    next_run_at,
    created_at
  );
  return getSeriesById(id)!;
}

export function listSeries(): Series[] {
  const db = getDb();
  return db
    .prepare("SELECT * FROM series ORDER BY created_at DESC")
    .all() as unknown as Series[];
}

export function getSeriesById(id: string): Series | undefined {
  const db = getDb();
  return db.prepare("SELECT * FROM series WHERE id = ?").get(id) as
    | Series
    | undefined;
}

export function updateSeries(id: string, patch: Partial<Series>) {
  const db = getDb();
  const fields = Object.keys(patch).filter((k) => k !== "id");
  if (fields.length === 0) return;
  const setClause = fields.map((f) => `${f} = ?`).join(", ");
  const values = fields.map((f) => (patch as Record<string, unknown>)[f]);
  db.prepare(`UPDATE series SET ${setClause} WHERE id = ?`).run(
    ...values,
    id
  );
}

export function deleteSeries(id: string) {
  const db = getDb();
  db.prepare("DELETE FROM series WHERE id = ?").run(id);
}

export function listDueSeries(nowIsoStr: string): Series[] {
  const db = getDb();
  return db
    .prepare(
      "SELECT * FROM series WHERE status = 'active' AND next_run_at <= ?"
    )
    .all(nowIsoStr) as unknown as Series[];
}

// --- Videos ---

export function createVideo(series_id: string): Video {
  const db = getDb();
  const id = newId();
  const ts = nowIso();
  db.prepare(
    `INSERT INTO videos (id, series_id, status, created_at, updated_at)
     VALUES (?, ?, 'queued', ?, ?)`
  ).run(id, series_id, ts, ts);
  return getVideoById(id)!;
}

export interface CreateCustomVideoInput {
  script: string;
  sceneDescription: string;
  voice: string;
  title?: string;
  mechanismBeat?: MechanismBeat;
}

function deriveTitleFromScript(script: string): string {
  const words = script.trim().split(/\s+/).slice(0, 8).join(" ");
  return words.length < script.trim().length ? `${words}…` : words;
}

export function createCustomVideo(input: CreateCustomVideoInput): Video {
  const db = getDb();
  const id = newId();
  const ts = nowIso();
  const title = input.title?.trim() || deriveTitleFromScript(input.script);
  const mechanismBeatJson = input.mechanismBeat ? JSON.stringify(input.mechanismBeat) : null;
  db.prepare(
    `INSERT INTO videos (id, series_id, status, title, script, voice, scene_description, mechanism_beat, created_at, updated_at)
     VALUES (?, NULL, 'queued', ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, title, input.script, input.voice, input.sceneDescription, mechanismBeatJson, ts, ts);
  return getVideoById(id)!;
}

export function listVideos(seriesId?: string): Video[] {
  const db = getDb();
  if (seriesId) {
    return db
      .prepare("SELECT * FROM videos WHERE series_id = ? ORDER BY created_at DESC")
      .all(seriesId) as unknown as Video[];
  }
  return db
    .prepare("SELECT * FROM videos ORDER BY created_at DESC")
    .all() as unknown as Video[];
}

export function getVideoById(id: string): Video | undefined {
  const db = getDb();
  return db.prepare("SELECT * FROM videos WHERE id = ?").get(id) as
    | Video
    | undefined;
}

export function updateVideo(id: string, patch: Partial<Video>) {
  const db = getDb();
  const fields = Object.keys(patch).filter((k) => k !== "id");
  if (fields.length === 0) return;
  const setClause = [...fields, "updated_at"].map((f) => `${f} = ?`).join(", ");
  const values = fields.map((f) => (patch as Record<string, unknown>)[f]);
  db.prepare(`UPDATE videos SET ${setClause} WHERE id = ?`).run(
    ...values,
    nowIso(),
    id
  );
}

export function deleteVideo(id: string) {
  const db = getDb();
  db.prepare("DELETE FROM videos WHERE id = ?").run(id);
}
