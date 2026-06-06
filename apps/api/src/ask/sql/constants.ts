export const ROW_CAP = Number(process.env.ASK_SQL_ROW_CAP ?? 200);
// 15s: agregações pesadas sobre os 2,1M contratos (ex.: GROUP BY contractor) passavam o
// EXPLAIN-gate mas excediam 5s na execução. 15s deixa-as completar; read-only + cap + gate limitam o risco.
export const STATEMENT_TIMEOUT_MS = Number(process.env.ASK_SQL_TIMEOUT_MS ?? 15000);
export const MAX_PLAN_COST = Number(process.env.ASK_SQL_MAX_COST ?? 5_000_000);
export const ASK_CATALOG_RICH = (process.env.ASK_CATALOG_RICH ?? "1") !== "0";
export const ASK_PRESENT = (process.env.ASK_PRESENT ?? "1") !== "0";
// 45s: o modelo cloud (qwen3-coder:480b) demora a gerar o HTML; 15s cortava quase sempre (verificado E2E).
export const ASK_PRESENT_TIMEOUT_MS = Number(process.env.ASK_PRESENT_TIMEOUT_MS ?? 45000);
