import { app } from "./app";

const port = Number(process.env.PORT ?? 3001);
console.log(`API em http://localhost:${port}`);
export default { port, fetch: app.fetch };
