import "./env";
/**
 * Standalone seat monitor:  npm run worker   (or: npm run worker:once)
 * Not needed when the web server runs with RUN_WORKER=1.
 */
import prisma from "../src/lib/prisma";
import { runWorker } from "../src/lib/worker-loop";

let stopping = false;
process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));

runWorker({ once: process.argv.includes("--once"), shouldStop: () => stopping })
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
