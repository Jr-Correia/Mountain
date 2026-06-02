import { sources } from "./registry";
import { upsertEvents } from "./store";

/** Scheduler in-process: corre cada fonte ao arranque e depois no seu intervalo. */
export function startScheduler() {
  for (const s of sources) {
    const run = async () => {
      try {
        const n = await upsertEvents(await s.run());
        console.log(`[scheduler] ${s.name}: ${n} eventos`);
      } catch (e: any) {
        console.error(`[scheduler] ${s.name} erro:`, e?.message ?? e);
      }
    };
    void run();
    setInterval(run, s.intervalMs);
  }
}
