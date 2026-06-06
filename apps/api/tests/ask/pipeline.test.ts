import { test, expect } from "bun:test";
import { CapabilityRegistry } from "../../src/ask/registry";
import { FakeLlm } from "../../src/ask/llm";
import { answerQuestion } from "../../src/ask/pipeline";
import { fakeCap } from "./_helpers";
import { sql } from "../../src/db/client";

test("answerQuestion produz um AskResult completo", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  const llm = new FakeLlm({
    complete: { capabilityId: "teste", params: { ano: 2017 } },
    narrate: "Houve um total de 1500 em 2017.",
  });
  const res = await answerQuestion("o que houve em 2017?", reg, llm);
  expect(res.capabilityId).toBe("teste");
  expect(res.narrative).toContain("1500");
  expect(res.sources.length).toBe(1);
  expect(res.unanswerable).toBeUndefined();
});

test("answerQuestion devolve unanswerable quando nada cobre", async () => {
  const reg = new CapabilityRegistry();
  const llm = new FakeLlm({ complete: { capabilityId: null, params: {}, unanswerableReason: "fora do catálogo" } });
  const res = await answerQuestion("xpto?", reg, llm);
  expect(res.capabilityId).toBeNull();
  expect(res.unanswerable?.reason).toBe("fora do catálogo");
});

test("answerQuestion degrada para unanswerable quando os params são inválidos (ZodError)", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  // O LLM escolheu a capacidade certa mas extraiu um param inválido (ano não-numérico).
  const llm = new FakeLlm({ complete: { capabilityId: "teste", params: { ano: "nao-e-numero" } } });
  const res = await answerQuestion("o que houve?", reg, llm);
  expect(res.capabilityId).toBe("teste");
  expect(res.unanswerable?.reason).toBeTruthy();
  expect(res.summary).toBeNull();
});

test("beco de lacuna de dados traz sugestões e regista a lacuna", async () => {
  await sql`TRUNCATE ask_gaps RESTART IDENTITY`;
  const reg = new CapabilityRegistry();
  reg.register(fakeCap); // examples: ["o que houve em 2017?"]
  const llm = new FakeLlm({ complete: { capabilityId: null, mode: "generic", sql: null, dataGap: "greves" } });
  const r = await answerQuestion("quantas greves?", reg, llm);
  expect(r.unanswerable?.reason).toContain("greves");
  expect(r.suggestions).toContain("o que houve em 2017?");
  const [gap] = await sql`SELECT topic FROM ask_gaps`;
  expect(gap.topic).toBe("greves");
});

test("mode=generic corre a consulta livre e devolve resultado com fonte query", async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, value_eur) VALUES ('c1','t','{}',10),('c2','t','{}',20)`;
  const llm = new FakeLlm({ complete: { capabilityId: null, mode: "generic", sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [] } });
  const reg = new CapabilityRegistry();
  const r = await answerQuestion("quantos contratos?", reg, llm);
  expect(r.capabilityId).toBe("consulta_livre");
  expect(r.sources.some((s) => s.kind === "query")).toBe(true);
});

test("mode=generic passa presentation e o narrador NÃO vê o html", async () => {
  await sql`TRUNCATE contracts`;
  await sql`INSERT INTO contracts (id, source, raw, value_eur) VALUES ('c1','t','{}',10),('c2','t','{}',20)`;
  let narratorSaw = "";
  const llm = {
    async complete(o: any) {
      // complete serve planner+generate+verify+present; o objeto canónico satisfaz todos os schemas
      return o.schema.parse({ capabilityId: null, mode: "generic", sql: "SELECT count(*)::int AS n FROM contracts", dataGap: null, ok: true, problems: [], html: "<svg></svg>" });
    },
    async narrate(o: any) { narratorSaw = o.user; return ""; },
  };
  const reg = new CapabilityRegistry();
  const r = await answerQuestion("quantos contratos?", reg, llm as any);
  expect(r.presentation?.html).toContain("<svg></svg>");
  expect(narratorSaw).not.toContain("<svg");   // o html nunca entra no prompt do narrador
});
