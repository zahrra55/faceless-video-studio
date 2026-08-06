export type SeriesStatus = "active" | "paused";
export type VideoStatus = "queued" | "processing" | "done" | "failed";

export interface Series {
  id: string;
  name: string;
  topic: string;
  style: string;
  voice: string;
  videos_per_run: number;
  interval_hours: number;
  status: SeriesStatus;
  next_run_at: string;
  created_at: string;
  fact_roster: string | null;
}

export interface Video {
  id: string;
  series_id: string | null;
  status: VideoStatus;
  title: string | null;
  script: string | null;
  file_path: string | null;
  thumbnail_path: string | null;
  duration_seconds: number | null;
  error: string | null;
  voice: string | null;
  scene_description: string | null;
  mechanism_beat: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  pexels_api_key: string;
  ollama_host: string;
  ollama_model: string;
  default_voice: string;
  resolution: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  pexels_api_key: "",
  ollama_host: "http://localhost:11434",
  ollama_model: "llama3.1:8b",
  default_voice: "en-US-GuyNeural",
  resolution: "1080x1920",
};

export type DiagramType = "flow" | "orbit" | "layers" | "none";

export interface MechanismBeat {
  sentence: string;
  diagramType: DiagramType;
  labels: string[];
}

export interface ScriptResult {
  title: string;
  narration: string;
  sceneKeywords: string[];
  mechanismBeat?: MechanismBeat;
}

export interface WordTiming {
  word: string;
  startSeconds: number;
  durationSeconds: number;
}
