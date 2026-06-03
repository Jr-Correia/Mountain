import { app } from "./app";
import { runWorker } from "./ask/worker";
import { getRegistry, getLlm } from "./ask/runtime";

const port = Number(process.env.PORT ?? 3001);
console.log(`API em http://localhost:${port}`);
// Worker do motor de perguntas — em background, não bloqueia o arranque.
runWorker(getRegistry(), getLlm()).catch((e) => console.error("[ask:worker]", e));
export default { port, idleTimeout: 120, fetch: app.fetch };
