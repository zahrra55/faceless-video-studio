"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VOICE_OPTIONS } from "@/lib/voices";

export default function CreateCustomVideoPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  const [sceneDescription, setSceneDescription] = useState("");
  const [voice, setVoice] = useState(VOICE_OPTIONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/videos/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim() || undefined,
        script,
        sceneDescription,
        voice,
      }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(JSON.stringify(data.error ?? "Failed to create video"));
      return;
    }
    router.push("/videos");
  }

  return (
    <div className="max-w-xl">
      <h1 className="mb-1 text-2xl font-semibold">Create Custom Video</h1>
      <p className="mb-6 text-sm text-neutral-400">
        A one-off video from your own script — no AI-written narration, no schedule.
        This never touches your series or existing videos; it just adds a new one
        whenever you submit this form.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Title" hint="Optional — auto-generated from your script if left blank.">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. My Custom Scene"
            className="input"
          />
        </Field>

        <Field
          label="Script"
          hint="The exact narration to be spoken, word for word — nothing is rewritten by AI."
        >
          <textarea
            required
            value={script}
            onChange={(e) => setScript(e.target.value)}
            placeholder="Type the exact scenario / narration you want spoken..."
            className="input min-h-40"
          />
        </Field>

        <Field
          label="Background media"
          hint="Describe the visuals you want — this is turned into stock-footage search terms."
        >
          <textarea
            required
            value={sceneDescription}
            onChange={(e) => setSceneDescription(e.target.value)}
            placeholder="e.g. close-up shots of Saturn's rings, slow orbiting camera, deep space nebulae in the background"
            className="input min-h-24"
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

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex gap-3">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? "Queuing…" : "Create video"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-neutral-200">{label}</span>
      {children}
      {hint && <span className="text-xs text-neutral-500">{hint}</span>}
    </label>
  );
}
