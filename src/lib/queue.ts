type Job = () => Promise<void>;

class JobQueue {
  private queue: Job[] = [];
  private running = false;

  push(job: Job): void {
    this.queue.push(job);
    void this.runNext();
  }

  private async runNext(): Promise<void> {
    if (this.running) return;
    const job = this.queue.shift();
    if (!job) return;
    this.running = true;
    try {
      await job();
    } catch (err) {
      console.error("Job failed unexpectedly:", err);
    } finally {
      this.running = false;
      void this.runNext();
    }
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __fvsQueue: JobQueue | undefined;
}

export function getQueue(): JobQueue {
  if (!globalThis.__fvsQueue) {
    globalThis.__fvsQueue = new JobQueue();
  }
  return globalThis.__fvsQueue;
}
