import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL não definido");

export const sql = postgres(url, { onnotice: () => {} });

// Cliente só-leitura para a consulta livre. Usa DATABASE_URL_RO se definido
// (login que herda o role mountain_ro); senão cai para o url principal — a
// execução envolve sempre a query numa transação READ ONLY, por isso continua segura.
const roUrl = process.env.DATABASE_URL_RO ?? url;
export const sqlRo = postgres(roUrl, { onnotice: () => {}, max: 4 });
