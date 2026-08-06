import path from "node:path";

// Kept outside the Next.js project root on purpose: Turbopack's dev-server
// file watcher globs the whole project tree, and it panics if it tries to
// read the SQLite WAL lock file (data/app.db-shm) while a portion of it is
// locked. Video output and temp render work also have no reason to be
// inside a directory Next.js watches/traces.
export const STUDIO_ROOT = path.join(process.cwd(), "..", "faceless-video-studio-data");
export const DATA_DIR = path.join(STUDIO_ROOT, "data");
export const OUTPUT_ROOT = path.join(STUDIO_ROOT, "output");
export const WORK_ROOT = path.join(STUDIO_ROOT, "work");
export const ASSETS_DIR = path.join(STUDIO_ROOT, "assets");
