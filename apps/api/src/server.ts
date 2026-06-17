import { app } from "./app";
import { runWorker } from "./ask/worker";
import { getRegistry, getLlm } from "./ask/runtime";
import { startScheduler, startIndicatorsSchedule, startLeadsSchedule, startLoopSchedule } from "./realtime/scheduler";
import { cacheGet, withLock } from "./cache";
import { warmCache } from "./warm";
import { sql } from "./db/client";
import { getOntology } from "./ontology";
import { validateOntology } from "./ontology/validate";
import { setOntologyReport } from "./ontology/report";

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

// Foundry: valida a ontologia contra a BD real (schema/índices/matviews/volumetria).
// Loga e CONTINUA — links de tipos vazios ficam "experimental" (a UI explica),
// problems de schema são bugs de declaração e gritam alto no log.
void (async () => {
  const report = await validateOntology(sql, getOntology());
  setOntologyReport(report);
  if (!report.ok) {
    console.error("[ontology] ⚠️ problemas de declaração vs schema real:");
    for (const p of report.problems) console.error(`  - ${p}`);
  } else {
    const states = Object.entries(report.states).map(([k, v]) => `${k}=${v}`).join(", ");
    console.log(`[ontology] ok — tipos ${Object.keys(report.counts).length}, links: ${states}`);
  }
})().catch((e) => console.error("[ontology] validação falhou:", e?.message ?? e));

// Cache fria no arranque (ex.: Redis novo ou TTL expirado): pré-aquece em
// background para o 1.º utilizador não pagar 30s+ no grafo/overview. O lock
// evita warms concorrentes; a sonda "overview" evita repetir quando já está quente.
void (async () => {
  if (await cacheGet("overview:summary")) return;
  console.log("[warm] cache fria no arranque — a pré-aquecer em background…");
  const t0 = Date.now();
  await withLock("warm-startup", 1800, () => warmCache());
  console.log(`[warm] pré-aquecimento concluído em ${((Date.now() - t0) / 1000).toFixed(0)}s`);
})().catch((e) => console.error("[warm] arranque falhou:", e?.message ?? e));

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
