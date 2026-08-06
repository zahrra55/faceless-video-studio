"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VOICE_OPTIONS } from "@/lib/voices";

export default function CreateSeriesPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [style, setStyle] = useState("engaging, upbeat, concise");
  const [voice, setVoice] = useState(VOICE_OPTIONS[0]);
  const [videosPerRun, setVideosPerRun] = useState(1);
  const [intervalHours, setIntervalHours] = useState(24);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/series", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        topic,
        style,
        voice,
        videos_per_run: videosPerRun,
        interval_hours: intervalHours,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(JSON.stringify(data.error ?? "Failed to create series"));
      return;
    }
    router.push("/series");
  }

  return (
    <div className="max-w-xl">
      <h1 className="mb-6 text-2xl font-semibold">Create New Series</h1>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Series name">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Daily Space Facts"
            className="input"
          />
        </Field>

        <Field label="Topic / niche" hint="The subject the AI will write narrations about each run.">
          <textarea
            required
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. Mind-blowing facts about space and astronomy"
            className="input min-h-20"
          />
        </Field>

        <Field label="Tone / style">
          <input
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="input"
          />
        </Field>

        <Field label="Voice">
          <select value={voice} onChange={(e) => setVoice(e.target.value)} className="input">
            {VOICE_OPTIONS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </Field>

        <div className="flex gap-4">
          <Field label="Videos per run" className="flex-1">
            <input
              type="number"
              min={1}
              max={10}
              value={videosPerRun}
              onChange={(e) => setVideosPerRun(Number(e.target.value))}
              className="input"
            />
          </Field>
          <Field label="Every N hours" className="flex-1">
            <input
              type="number"
              min={1}
              max={720}
              value={intervalHours}
              onChange={(e) => setIntervalHours(Number(e.target.value))}
              className="input"
            />
          </Field>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? "Creating…" : "Create series"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <span className="text-sm font-medium text-neutral-200">{label}</span>
      {children}
      {hint && <span className="text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}
