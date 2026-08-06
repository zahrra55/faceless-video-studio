import { NextResponse } from "next/server";
import { z } from "zod";
import { createSeries, listSeries } from "@/lib/db";

const createSchema = z.object({
  name: z.string().min(1),
  topic: z.string().min(1),
  style: z.string().min(1).default("engaging, upbeat, concise"),
  voice: z.string().min(1).default("en-US-AriaNeural"),
  videos_per_run: z.coerce.number().int().min(1).max(10).default(1),
  interval_hours: z.coerce.number().min(1).max(24 * 30).default(24),
});

export async function GET() {
  return NextResponse.json(listSeries());
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const series = createSeries(parsed.data);
  return NextResponse.json(series, { status: 201 });
}
