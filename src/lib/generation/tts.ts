import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import fs from "node:fs/promises";
import { WordTiming } from "../types";

interface TtsResult {
  audioPath: string;
  words: WordTiming[];
}

interface EdgeTtsMetadataEntry {
  Type: string;
  Data: {
    Offset: number;
    Duration: number;
    text: { Text: string };
  };
}

export async function synthesizeSpeech(
  text: string,
  voice: string,
  outDir: string
): Promise<TtsResult> {
  await fs.mkdir(outDir, { recursive: true });

  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.WEBM_24KHZ_16BIT_MONO_OPUS, {
      wordBoundaryEnabled: true,
    });
  } catch (err) {
    throw new Error(
      `Could not start Edge TTS (voice "${voice}"): ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  const { audioFilePath, metadataFilePath } = await tts.toFile(outDir, text, {
    rate: "+8%",
  });
  tts.close();

  let words: WordTiming[] = [];
  if (metadataFilePath) {
    const raw = await fs.readFile(metadataFilePath, "utf-8");
    const parsed = JSON.parse(raw) as { Metadata: EdgeTtsMetadataEntry[] };
    words = parsed.Metadata.filter((m) => m.Type === "WordBoundary").map((m) => ({
      word: m.Data.text.Text,
      startSeconds: m.Data.Offset / 10_000_000,
      durationSeconds: m.Data.Duration / 10_000_000,
    }));
  }

  return { audioPath: audioFilePath, words };
}
