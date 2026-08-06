"use client";

import { useEffect, useState } from "react";
import type { AppSettings } from "@/lib/types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then(setSettings);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setSaved(false);
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (!settings) return <p className="text-neutral-400">Loading…</p>;

  return (
    <div className="max-w-xl">
      <h1 className="mb-6 text-2xl font-semibold">Settings</h1>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field
          label="Pexels API key"
          hint="Free at pexels.com/api — used to fetch background stock footage."
        >
          <input
            value={settings.pexels_api_key}
            onChange={(e) => setSettings({ ...settings, pexels_api_key: e.target.value })}
            placeholder="paste your free Pexels API key"
            className="input"
          />
        </Field>

        <Field label="Ollama host" hint="Where your local Ollama server is running.">
          <input
            value={settings.ollama_host}
            onChange={(e) => setSettings({ ...settings, ollama_host: e.target.value })}
            className="input"
          />
        </Field>

        <Field label="Ollama model" hint="Must already be pulled, e.g. `ollama pull llama3.2:3b`.">
          <input
            value={settings.ollama_model}
            onChange={(e) => setSettings({ ...settings, ollama_model: e.target.value })}
            className="input"
          />
        </Field>

        <Field label="Default voice">
          <input
            value={settings.default_voice}
            onChange={(e) => setSettings({ ...settings, default_voice: e.target.value })}
            className="input"
          />
        </Field>

        <Field label="Resolution">
          <input
            value={settings.resolution}
            onChange={(e) => setSettings({ ...settings, resolution: e.target.value })}
            className="input"
          />
        </Field>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save settings"}
          </button>
          {saved && <span className="text-sm text-emerald-400">Saved</span>}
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
