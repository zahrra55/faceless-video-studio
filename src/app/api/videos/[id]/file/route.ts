import fs from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { getVideoById } from "@/lib/db";
import { STUDIO_ROOT } from "@/lib/paths";

export async function GET(request: Request, ctx: RouteContext<"/api/videos/[id]/file">) {
  const { id } = await ctx.params;
  const video = getVideoById(id);
  if (!video?.file_path) {
    return new Response("Not found", { status: 404 });
  }

  const filePath = path.join(STUDIO_ROOT, video.file_path);
  const stat = await fs.promises.stat(filePath).catch(() => null);
  if (!stat) return new Response("Not found", { status: 404 });

  const range = request.headers.get("range");
  if (!range) {
    const stream = Readable.toWeb(fs.createReadStream(filePath)) as ReadableStream;
    return new Response(stream, {
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(stat.size),
        "Accept-Ranges": "bytes",
      },
    });
  }

  const match = /bytes=(\d+)-(\d*)/.exec(range);
  const start = match ? parseInt(match[1], 10) : 0;
  const end = match && match[2] ? parseInt(match[2], 10) : stat.size - 1;
  const stream = Readable.toWeb(
    fs.createReadStream(filePath, { start, end })
  ) as ReadableStream;

  return new Response(stream, {
    status: 206,
    headers: {
      "Content-Type": "video/mp4",
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Accept-Ranges": "bytes",
      "Content-Length": String(end - start + 1),
    },
  });
}
