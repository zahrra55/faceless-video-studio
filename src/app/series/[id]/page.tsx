"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { use } from "react";
import type { Series, Video } from "@/lib/types";
import VideoCard from "@/app/videos/VideoCard";

export default function SeriesDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [series, setSeries] = useState<Series | null>(null);
  const [videos, setVideos] = useState<Video[] | null>(null);

  async function load() {
    const [seriesRes, videosRes] = await Promise.all([
      fetch(`/api/series/${id}`),
      fetch(`/api/videos?seriesId=${id}`),
    ]);
    if (seriesRes.ok) setSeries(await seriesRes.json());
    if (videosRes.ok) setVideos(await videosRes.json());
  }

  useEffect(() => {
    load();
    const interval = setInterval(load, 4000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (series === null) return <p className="text-neutral-400">Loading…</p>;

  return (
    <div>
      <Link href="/series" className="text-sm text-neutral-400 hover:underline">
        ← Back to Series
      </Link>
      <h1 className="mt-2 mb-1 text-2xl font-semibold">{series.name}</h1>
      <p className="mb-6 text-neutral-400">{series.topic}</p>

      <div className="mb-8 flex flex-wrap gap-4 text-sm text-neutral-400">
        <span>Voice: {series.voice}</span>
        <span>Style: {series.style}</span>
        <span>
          {series.videos_per_run} video(s) every {series.interval_hours}h
        </span>
        <span>Status: {series.status}</span>
      </div>

      <h2 className="mb-3 text-lg font-medium">Videos</h2>
      {videos === null && <p className="text-neutral-400">Loading…</p>}
      {videos !== null && videos.length === 0 && (
        <p className="text-neutral-400">No videos generated for this series yet.</p>
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {videos?.map((v) => (
          <VideoCard key={v.id} video={v} onChanged={load} />
        ))}
      </div>
    </div>
  );
}
