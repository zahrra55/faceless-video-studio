import { NextResponse } from "next/server";
import { z } from "zod";
import { createCustomVideo } from "@/lib/db";
import { generateCustomVideo } from "@/lib/generation/pipeline";
import { getQueue } from "@/lib/queue";

const customVideoSchema = z.object({
  script: z.string().min(1),
  sceneDescription: z.string().min(1),
  voice: z.string().min(1).default("en-US-GuyNeural"),
  title: z.string().optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = customVideoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const video = createCustomVideo(parsed.data);
  getQueue().push(() => generateCustomVideo(video.id));

  return NextResponse.json(video, { status: 202 });
}
