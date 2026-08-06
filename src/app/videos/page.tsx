"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Video } from "@/lib/types";
import VideoCard from "./VideoCard";

export default function VideosPage() {
  const [videos, setVideos] = useState<Video[] | null>(null);

  async function load() {
    const res = await fetch("/api/videos");
    setVideos(await res.json());
  }

  useEffect(() => {
    load();
    const interval = setInterval(load, 4000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Videos</h1>
        <div className="flex gap-2">
          <Link
            href="/videos/import"
            className="rounded-md border border-neutral-700 px-4 py-2 text-sm font-medium hover:bg-neutral-800"
          >
            Import from Gemini
          </Link>
          <Link
            href="/videos/create"
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
          >
            Create Custom Video
          </Link>
        </div>
      </div>
      {videos === null && <p className="text-neutral-400">Loading…</p>}
      {videos !== null && videos.length === 0 && (
        <p className="text-neutral-400">
          No videos yet. Create a series and click &ldquo;Run now&rdquo; to generate one.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {videos?.map((v) => (
          <VideoCard key={v.id} video={v} onChanged={load} />
        ))}
      </div>
    </div>
  );
}
