import { loadLocalEnv } from "./load-env";

loadLocalEnv();

const { runDueJobs, scheduleRecurringJobs } = await import("../jobs/runner");

console.info("COOPilot job worker started. Ctrl-C to stop.");

let stopped = false;
process.on("SIGINT", () => {
  stopped = true;
});

while (!stopped) {
  try {
    await scheduleRecurringJobs();
    const result = await runDueJobs();
    if (result.processed > 0) {
      console.info(`Processed ${result.processed} job(s), ${result.remaining} still due.`);
    }
  } catch (error) {
    console.error(error);
  }
  await new Promise((resolve) => setTimeout(resolve, 5_000));
}

const { closeDb } = await import("../db/client");
await closeDb();
