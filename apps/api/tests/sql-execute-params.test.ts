// runReadOnly com bind params (DIA-0 Foundry): valores NUNCA interpolados na
// string — placeholders $n via protocolo estendido. Gate de custo parametrizável.
import { describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import { runReadOnly } from "../src/ask/sql/execute";

describe("runReadOnly — bind params", () => {
  it("retrocompatível: sem params continua a funcionar", async () => {
    const rows = await runReadOnly(sql, "SELECT 1 AS um");
    expect(rows).toEqual([{ um: 1 }]);
  });

  it("passa params por placeholder $1", async () => {
    const rows = await runReadOnly(sql, "SELECT $1::int AS v, $2::text AS t", [42, "olá"]);
    expect(rows).toEqual([{ v: 42, t: "olá" }]);
  });

  it("string maliciosa fica literal (não é interpolada)", async () => {
    const evil = "'; DROP TABLE contracts; --";
    const rows = await runReadOnly(sql, "SELECT $1::text AS v", [evil]);
    expect(rows[0]!.v).toBe(evil);
    // a tabela continua viva
    const [ok] = await sql`SELECT count(*)::int AS n FROM contracts`;
    expect(typeof ok.n).toBe("number");
  });

  it("rejeita escrita (transação READ ONLY)", async () => {
    await expect(
      runReadOnly(sql, "DELETE FROM contracts WHERE id = $1", ["x"]),
    ).rejects.toThrow();
  });

  it("maxCost baixo rejeita query cara, com erro honesto", async () => {
    await expect(
      runReadOnly(sql, "SELECT count(*) FROM generate_series(1, 10000000)", [], { maxCost: 10 }),
    ).rejects.toThrow(/demasiado pesada/);
  });

  it("maxCost por omissão deixa passar queries normais com params", async () => {
    const rows = await runReadOnly(sql, "SELECT $1::int + 1 AS v", [1]);
    expect(rows).toEqual([{ v: 2 }]);
  });
});
