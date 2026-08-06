"use client";

import { useState } from "react";
import type { Video } from "@/lib/types";

const STATUS_STYLES: Record<Video["status"], string> = {
  queued: "bg-neutral-800 text-neutral-400",
  processing: "bg-amber-900 text-amber-300",
  done: "bg-emerald-900 text-emerald-300",
  failed: "bg-red-900 text-red-300",
};

export default function VideoCard({
  video,
  onChanged,
}: {
  video: Video;
  onChanged?: () => void;
}) {
  const [deleting, setDeleting] = useState(false);

  async function remove() {
    if (!confirm(`Delete video "${video.title ?? video.id}"?`)) return;
    setDeleting(true);
    await fetch(`/api/videos/${video.id}`, { method: "DELETE" });
    setDeleting(false);
    onChanged?.();
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-neutral-800 bg-neutral-900">
      <div className="aspect-[9/16] w-full bg-black">
        {video.status === "done" ? (
          <video
            src={`/api/videos/${video.id}/file`}
            poster={`/api/videos/${video.id}/thumbnail`}
            controls
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-neutral-500">
            {video.status === "failed" ? "Failed" : "Rendering…"}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium">{video.title ?? "Untitled"}</p>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_STYLES[video.status]}`}>
            {video.status}
          </span>
        </div>
        {video.error && (
          <p className="text-xs text-red-400 break-words">{video.error}</p>
        )}
        <div className="flex gap-2">
          {video.status === "done" && (
            <a
              href={`/api/videos/${video.id}/file`}
              download
              className="rounded-md border border-neutral-700 px-2 py-1 text-xs hover:bg-neutral-800"
            >
              Download
            </a>
          )}
          <button
            disabled={deleting}
            onClick={remove}
            className="rounded-md border border-red-900 px-2 py-1 text-xs text-red-400 hover:bg-red-950 disabled:opacity-50"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
