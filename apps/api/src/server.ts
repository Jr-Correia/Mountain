import { app } from "./app";
import { runWorker } from "./ask/worker";
import { getRegistry, getLlm } from "./ask/runtime";
import { startScheduler, startIndicatorsSchedule } from "./realtime/scheduler";

const port = Number(process.env.PORT ?? 3001);
console.log(`API em http://localhost:${port}`);
// Worker do motor de perguntas — em background, não bloqueia o arranque.
runWorker(getRegistry(), getLlm()).catch((e) => console.error("[ask:worker]", e));

// Schedulers in-process — desligados por omissão; ligar com ENABLE_SCHEDULER=1.
// Em dev (--watch reinicia a cada gravação) deixar desligado evita martelar as APIs
// externas. Em produção: ENABLE_SCHEDULER=1 aqui, ou correr `bun run scheduler` à parte.
if (process.env.ENABLE_SCHEDULER === "1") {
  startScheduler();
  startIndicatorsSchedule();
  console.log("[scheduler] ligado (ENABLE_SCHEDULER=1)");
}

export default { port, idleTimeout: 120, fetch: app.fetch };
