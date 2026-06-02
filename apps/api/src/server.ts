import { app } from "./app";

const port = Number(process.env.PORT ?? 3001);
console.log(`API em http://localhost:${port}`);
// Análises a frio (cache miss sobre milhões de linhas) podem passar dos 10s
// por defeito do Bun.serve. Damos folga; com cache os pedidos são instantâneos.
export default { port, idleTimeout: 120, fetch: app.fetch };
