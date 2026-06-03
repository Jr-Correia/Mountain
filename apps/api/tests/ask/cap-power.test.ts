import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements, seedTestGovernment } from "../helpers/db";
import { upsertContracts } from "../../src/repo/contracts";
import { parseBaseContract } from "../../src/sources/base-gov/parse";
import sample from "../fixtures/signals-sample.json";
import { quemGovernava, gastoPorGoverno } from "../../src/ask/capabilities/power";

beforeEach(async () => {
  await resetContracts(); await resetAmendments(); await resetAnnouncements();
  await upsertContracts(sample.map(parseBaseContract));
  await seedTestGovernment();
});

test("quem_governava devolve o governo ativo na data + fonte", async () => {
  const r = await quemGovernava.run({ date: "2017-06-01" });
  const s = r.summary as any;
  expect(s.governo).toBe("Governo de Teste");
  expect(s.primeiroMinistro).toBe("PM Teste");
  expect(r.sources[0]?.id).toBe("gov-test");
  expect(r.viz.kind).toBe("kpi");
});

test("quem_governava aceita ano (YYYY) e normaliza para data", async () => {
  const r = await quemGovernava.run({ ano: "2015" });
  expect((r.summary as any).governo).toBe("Governo de Teste");
});

test("quem_governava aceita o campo 'data' alternativo do LLM", async () => {
  const r = await quemGovernava.run({ data: "2019-03-10" });
  expect((r.summary as any).governo).toBe("Governo de Teste");
});

test("gasto_por_governo devolve gasto e contratos por mandato", async () => {
  const r = await gastoPorGoverno.run({});
  const s = r.summary as any;
  expect(s.governos.length).toBe(1);
  expect(s.governos[0].governo).toBe("Governo de Teste");
  expect(typeof s.governos[0].gasto).toBe("number");
});
