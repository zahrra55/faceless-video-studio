import { NextResponse } from "next/server";
import { z } from "zod";
import { createCustomVideo, getSettings } from "@/lib/db";
import { parseGeminiOutput } from "@/lib/generation/script";
import { generateCustomVideo } from "@/lib/generation/pipeline";
import { getQueue } from "@/lib/queue";

const importSchema = z.object({
  rawText: z.string().min(1),
  voice: z.string().min(1).default("en-US-GuyNeural"),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const settings = getSettings();
  let extracted;
  try {
    extracted = await parseGeminiOutput(parsed.data.rawText, {
      host: settings.ollama_host,
      model: settings.ollama_model,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 422 }
    );
  }

  const video = createCustomVideo({
    script: extracted.script,
    sceneDescription: extracted.sceneDescription,
    voice: parsed.data.voice,
    title: extracted.title,
    mechanismBeat: extracted.mechanismBeat,
  });
  getQueue().push(() => generateCustomVideo(video.id));

  return NextResponse.json(video, { status: 202 });
}
