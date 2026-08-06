"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Series } from "@/lib/types";

export default function SeriesListPage() {
  const [series, setSeries] = useState<Series[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/series");
    setSeries(await res.json());
  }

  useEffect(() => {
    load();
  }, []);

  async function togglePause(s: Series) {
    setBusyId(s.id);
    await fetch(`/api/series/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: s.status === "active" ? "paused" : "active" }),
    });
    await load();
    setBusyId(null);
  }

  async function runNow(s: Series) {
    setBusyId(s.id);
    await fetch(`/api/series/${s.id}/run`, { method: "POST" });
    await load();
    setBusyId(null);
  }

  async function remove(s: Series) {
    if (!confirm(`Delete series "${s.name}"? Its generated videos stay on disk.`)) return;
    setBusyId(s.id);
    await fetch(`/api/series/${s.id}`, { method: "DELETE" });
    await load();
    setBusyId(null);
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Series</h1>
        <Link
          href="/series/create"
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Create New Series
        </Link>
      </div>

      {series === null && <p className="text-neutral-400">Loading…</p>}
      {series !== null && series.length === 0 && (
        <p className="text-neutral-400">
          No series yet. Create one to start auto-generating videos on a schedule.
        </p>
      )}

      <div className="flex flex-col gap-3">
        {series?.map((s) => (
          <div
            key={s.id}
            className="flex items-center justify-between rounded-lg border border-neutral-800 bg-neutral-900 px-4 py-3"
          >
            <div>
              <Link href={`/series/${s.id}`} className="font-medium hover:underline">
                {s.name}
              </Link>
              <p className="text-sm text-neutral-400">{s.topic}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {s.videos_per_run} video(s) every {s.interval_hours}h · next run{" "}
                {new Date(s.next_run_at).toLocaleString()}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  s.status === "active"
                    ? "bg-emerald-900 text-emerald-300"
                    : "bg-neutral-800 text-neutral-400"
                }`}
              >
                {s.status}
              </span>
              <button
                disabled={busyId === s.id}
                onClick={() => runNow(s)}
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm hover:bg-neutral-800 disabled:opacity-50"
              >
                Run now
              </button>
              <button
                disabled={busyId === s.id}
                onClick={() => togglePause(s)}
                className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm hover:bg-neutral-800 disabled:opacity-50"
              >
                {s.status === "active" ? "Pause" : "Resume"}
              </button>
              <button
                disabled={busyId === s.id}
                onClick={() => remove(s)}
                className="rounded-md border border-red-900 px-3 py-1.5 text-sm text-red-400 hover:bg-red-950 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
