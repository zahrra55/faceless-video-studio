import cron from "node-cron";
import { createVideo, listDueSeries, updateSeries } from "./db";
import { generateVideoForSeries } from "./generation/pipeline";
import { getQueue } from "./queue";
import type { Series } from "./types";

declare global {
  // eslint-disable-next-line no-var
  var __fvsSchedulerStarted: boolean | undefined;
}

function computeNextRun(intervalHours: number): string {
  return new Date(Date.now() + intervalHours * 3600 * 1000).toISOString();
}

export function enqueueSeriesRun(series: Series): void {
  const queue = getQueue();
  for (let i = 0; i < series.videos_per_run; i++) {
    const video = createVideo(series.id);
    queue.push(() => generateVideoForSeries(series, video.id));
  }
}

export function startScheduler(): void {
  if (globalThis.__fvsSchedulerStarted) return;
  globalThis.__fvsSchedulerStarted = true;

  cron.schedule("* * * * *", () => {
    const due = listDueSeries(new Date().toISOString());
    for (const series of due) {
      updateSeries(series.id, {
        next_run_at: computeNextRun(series.interval_hours),
      });
      enqueueSeriesRun(series);
    }
  });

  console.log("[scheduler] started — checking for due series every minute");
}
