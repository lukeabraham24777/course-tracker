/** Starts the seat monitor inside the web server when RUN_WORKER=1 (single-service hosting). */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.RUN_WORKER === "1") {
    const { runWorker } = await import("./lib/worker-loop");
    runWorker().catch((e) => console.error("[worker] crashed:", e));
  }
}
