export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const g = globalThis as unknown as { __threadsflowSchedulerStarted?: boolean };
    if (g.__threadsflowSchedulerStarted) return;
    g.__threadsflowSchedulerStarted = true;

    const { processDuePublishJobs } = await import("@/lib/scheduler/worker");
    setInterval(() => {
      processDuePublishJobs().catch(() => {});
    }, 60_000);
  }
}
