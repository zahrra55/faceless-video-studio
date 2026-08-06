import fs from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { getVideoById } from "@/lib/db";
import { STUDIO_ROOT } from "@/lib/paths";

export async function GET(_req: Request, ctx: RouteContext<"/api/videos/[id]/thumbnail">) {
  const { id } = await ctx.params;
  const video = getVideoById(id);
  if (!video?.thumbnail_path) {
    return new Response("Not found", { status: 404 });
  }
  const filePath = path.join(STUDIO_ROOT, video.thumbnail_path);
  const stat = await fs.promises.stat(filePath).catch(() => null);
  if (!stat) return new Response("Not found", { status: 404 });

  const stream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
  return new Response(stream, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(stat.size),
    },
  });
}
