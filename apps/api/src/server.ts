import { app } from "./app";
import { runWorker } from "./ask/worker";
import { getRegistry, getLlm } from "./ask/runtime";
import { startScheduler, startIndicatorsSchedule, startLeadsSchedule, startLoopSchedule } from "./realtime/scheduler";

const port = Number(process.env.PORT ?? 3001);
console.log(`API em http://localhost:${port}`);
// 2ª parede de segurança da consulta livre: sem DATABASE_URL_RO (login que herda o role
// mountain_ro), o SQL gerado pela IA corre com as credenciais de escrita — só a transação
// READ ONLY o protege. Avisar para que a parede não fique esquecida no deploy.
if (!process.env.DATABASE_URL_RO) {
  console.warn("[ask] ⚠️ DATABASE_URL_RO não definido — a consulta livre usa a ligação RW (só a transação READ ONLY protege). Define um login que herde o role mountain_ro no deploy.");
}
// Worker do motor de perguntas — em background, não bloqueia o arranque.
runWorker(getRegistry(), getLlm()).catch((e) => console.error("[ask:worker]", e));

// Schedulers in-process — desligados por omissão; ligar com ENABLE_SCHEDULER=1.
// Em dev (--watch reinicia a cada gravação) deixar desligado evita martelar as APIs
// externas. Em produção: ENABLE_SCHEDULER=1 aqui, ou correr `bun run scheduler` à parte.
if (process.env.ENABLE_SCHEDULER === "1") {
  startScheduler();
  startIndicatorsSchedule();
  startLeadsSchedule();
  startLoopSchedule();
  console.log("[scheduler] ligado (ENABLE_SCHEDULER=1)");
}

export default { port, idleTimeout: 120, fetch: app.fetch };
