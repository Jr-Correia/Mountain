// Pool de leitura DEDICADO da API de objetos (arquitetura §6): separado do `sql`
// principal e do `sqlRo` (max:4) do /ask — 4 pedidos lentos de objetos não podem
// esfomear a API inteira nem o motor de perguntas (e vice-versa).
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL não definido");

export const sqlObjects = postgres(url, { onnotice: () => {}, max: 4 });
