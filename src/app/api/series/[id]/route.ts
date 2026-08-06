import { NextResponse } from "next/server";
import { deleteSeries, getSeriesById, updateSeries } from "@/lib/db";

const PATCHABLE_FIELDS = [
  "status",
  "name",
  "topic",
  "style",
  "voice",
  "videos_per_run",
  "interval_hours",
  "fact_roster",
] as const;

export async function GET(_req: Request, ctx: RouteContext<"/api/series/[id]">) {
  const { id } = await ctx.params;
  const series = getSeriesById(id);
  if (!series) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(series);
}

export async function PATCH(req: Request, ctx: RouteContext<"/api/series/[id]">) {
  const { id } = await ctx.params;
  const existing = getSeriesById(id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  for (const key of PATCHABLE_FIELDS) {
    if (key in body) patch[key] = (body as Record<string, unknown>)[key];
  }
  updateSeries(id, patch);
  return NextResponse.json(getSeriesById(id));
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/series/[id]">) {
  const { id } = await ctx.params;
  deleteSeries(id);
  return NextResponse.json({ ok: true });
}
