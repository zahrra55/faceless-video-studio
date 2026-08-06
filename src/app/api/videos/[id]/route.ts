import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { deleteVideo, getVideoById } from "@/lib/db";
import { STUDIO_ROOT } from "@/lib/paths";

export async function GET(_req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  const { id } = await ctx.params;
  const video = getVideoById(id);
  if (!video) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(video);
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/videos/[id]">) {
  const { id } = await ctx.params;
  const video = getVideoById(id);
  if (video?.file_path) {
    await fs.rm(path.join(STUDIO_ROOT, video.file_path), { force: true }).catch(() => {});
  }
  if (video?.thumbnail_path) {
    await fs.rm(path.join(STUDIO_ROOT, video.thumbnail_path), { force: true }).catch(() => {});
  }
  deleteVideo(id);
  return NextResponse.json({ ok: true });
}
