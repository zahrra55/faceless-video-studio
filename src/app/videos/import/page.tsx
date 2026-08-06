"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { VOICE_OPTIONS } from "@/lib/voices";

export default function ImportFromGeminiPage() {
  const router = useRouter();
  const [rawText, setRawText] = useState("");
  const [voice, setVoice] = useState(VOICE_OPTIONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch("/api/videos/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawText, voice }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(typeof data.error === "string" ? data.error : JSON.stringify(data.error ?? "Failed to import"));
      return;
    }
    router.push("/videos");
  }

  return (
    <div className="max-w-xl">
      <h1 className="mb-1 text-2xl font-semibold">Import from Gemini</h1>
      <p className="mb-6 text-sm text-neutral-400">
        Paste whatever your Opal/Gemini workflow produced — a hook, a full
        script, a scenario description, any mix, in any format. A local model
        sorts out the title, narration, and background-visual description and
        starts rendering immediately.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Pasted output" hint="The raw text from your Gemini/Opal app, unedited.">
          <textarea
            required
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste everything Opal gave you here..."
            className="input min-h-60"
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
            {saving ? "Parsing…" : "Create video from this"}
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
