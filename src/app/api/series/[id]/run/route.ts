import { NextResponse } from "next/server";
import { createVideo, getSeriesById } from "@/lib/db";
import { generateVideoForSeries } from "@/lib/generation/pipeline";
import { getQueue } from "@/lib/queue";

export async function POST(_req: Request, ctx: RouteContext<"/api/series/[id]/run">) {
  const { id } = await ctx.params;
  const series = getSeriesById(id);
  if (!series) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const video = createVideo(series.id);
  getQueue().push(() => generateVideoForSeries(series, video.id));

  return NextResponse.json(video, { status: 202 });
}
