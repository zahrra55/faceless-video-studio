import { NextResponse } from "next/server";
import { listVideos } from "@/lib/db";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const seriesId = searchParams.get("seriesId") ?? undefined;
  return NextResponse.json(listVideos(seriesId));
}
