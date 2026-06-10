// Scheduler dedicado ao loop auto-research (Descobertas).
//   bun run loop:schedule
// Intervalo: LOOP_SCHEDULE_MS (default 6h). Pares por corrida: MAX_PAIRS_PER_RUN (default 20).

import { startLoopSchedule } from "./realtime/scheduler";
import { runLoopDiscovery } from "./analysis/loop-run";

if (import.meta.main) {
  const intervalH = (Number(process.env.LOOP_SCHEDULE_MS) || 6 * 3_600_000) / 3_600_000;
  console.log(`[loop-scheduler] a arrancar — corrida inicial + a cada ${intervalH}h`);
  const initial = await runLoopDiscovery();
  console.log("[loop-scheduler] corrida inicial:", initial ?? "ignorado (lock)");
  startLoopSchedule();
  console.log("[loop-scheduler] agenda activa — processo a manter-se vivo");
}
